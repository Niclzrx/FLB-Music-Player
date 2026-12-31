// FLB Music - Windows SMTC bridge
//
// Publishes the player to the Windows System Media Transport Controls so the
// desktop widgets (Rainmeter, notch overlays, the Windows media flyout, the
// lock screen and the media keys) show the track and control it.
//
// Electron 13 ships Chromium 91, whose media session reaches Windows with no
// metadata, no timeline and no working buttons, so the app talks to this
// helper through stdin/stdout using one JSON object per line:
//
//   in : {"type":"update","title":"..","artist":"..","album":"..",
//         "artwork":"data:image/jpeg;base64,..","position":12.5,
//         "duration":240,"playing":true}
//   in : {"type":"clear"}
//   out: {"type":"ready"}
//   out: {"type":"action","action":"play"|"pause"|"next"|"previous"|"stop"}
//
// Build (no SDK needed, csc ships with .NET Framework):
//   powershell -File build-smtc-bridge.ps1

using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using Windows.Media;
using Windows.Media.Playback;
using Windows.Storage.Streams;

class SmtcBridge
{
    // The installer's appId. The media card and the toasts look this id up in
    // the registry (Software\Classes\AppUserModelId) to show the name and the
    // logo of the player.
    const string AppId = "com.flb.flbmusic";
    const string DisplayName = "FLB Music";

    // The player's executable, passed on the command line.
    static string PlayerIcon;

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    static extern int SetCurrentProcessExplicitAppUserModelID(string appId);

    /**
     * Registers this player with the shell, so the media card and the toasts
     * show "FLB Music" with its logo instead of an unknown application. The
     * installer's shortcut ships without the AppUserModelID property, so the
     * registry is what the shell has to resolve the name and the icon from.
     */
    static void IdentifyApp()
    {
        // The registry: the shell reads it when no shortcut carries the id,
        // and unlike the shortcut it is always writable.
        try
        {
            using (Microsoft.Win32.RegistryKey registry =
                Microsoft.Win32.Registry.CurrentUser.CreateSubKey(@"Software\Classes\AppUserModelId\" + AppId))
            {
                if (registry != null)
                {
                    registry.SetValue("DisplayName", DisplayName);
                    // The icon of the player: the shell draws it on the card
                    // and in the toasts that carry this id.
                    registry.SetValue("IconUri",
                        PlayerIcon ?? System.Diagnostics.Process.GetCurrentProcess().MainModule.FileName);
                }
            }
        }
        catch (Exception error)
        {
            Emit("{\"type\":\"log\",\"msg\":\"identify-registry " + Escape(error.Message) + "\"}");
        }
    }

    static readonly object Gate = new object();
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer();

    static MediaPlayer player;
    static SystemMediaTransportControls smtc;

    static string title = "";
    static string artist = "";
    static string album = "";
    static string artworkKey = "";
    static string artworkFile = "";
    static double positionSeconds;
    static double durationSeconds;
    static bool playing;
    static DateTime lastTickUtc = DateTime.UtcNow;

    static void Emit(string line)
    {
        try
        {
            Console.WriteLine(line);
            Console.Out.Flush();
        }
        catch (Exception)
        {
            // The app is gone; Main exits when stdin closes.
        }
    }

    /**
     * Blocks until a WinRT asynchronous operation is done. The async helpers
     * of .NET (AsTask) need a reference this build does not carry, so the
     * completion handler of the operation itself is used instead.
     */
    static T WaitWinRt<T>(Windows.Foundation.IAsyncOperation<T> operation)
    {
        System.Threading.ManualResetEvent done = new System.Threading.ManualResetEvent(false);
        T result = default(T);
        Exception failure = null;
        operation.Completed = (sender, status) =>
        {
            try
            {
                result = sender.GetResults();
            }
            catch (Exception error)
            {
                failure = error;
            }
            finally
            {
                done.Set();
            }
        };
        done.WaitOne();
        if (failure != null) throw failure;
        return result;
    }

    static string Escape(string value)
    {
        if (string.IsNullOrEmpty(value)) return "";
        StringBuilder builder = new StringBuilder(value.Length + 8);
        foreach (char character in value)
        {
            if (character == '"' || character == '\\') builder.Append('\\').Append(character);
            else if (character == '\n') builder.Append("\\n");
            else if (character == '\r') builder.Append("\\r");
            else if (character == '\t') builder.Append("\\t");
            else if (character < ' ') builder.Append("\\u").Append(((int)character).ToString("x4"));
            else builder.Append(character);
        }
        return builder.ToString();
    }

    static void OnSeek(Windows.Media.Playback.MediaPlaybackCommandManager sender, Windows.Media.Playback.MediaPlaybackCommandManagerPositionReceivedEventArgs args)
    {
        // Only the seek bar comes through the CommandManager; the transport
        // buttons are taken from ButtonPressed so each press is reported once.
        args.Handled = true;
        Emit("{\"type\":\"action\",\"action\":\"seek\",\"position\":" + args.Position.TotalSeconds.ToString(System.Globalization.CultureInfo.InvariantCulture) + "}");
    }

    static void SendAction(string action)
    {
        Emit("{\"type\":\"action\",\"action\":\"" + action + "\"}");
    }

    static void OnButton(SystemMediaTransportControls sender, SystemMediaTransportControlsButtonPressedEventArgs args)
    {
        switch (args.Button)
        {
            case SystemMediaTransportControlsButton.Play:
                SendAction("play");
                break;
            case SystemMediaTransportControlsButton.Pause:
                SendAction("pause");
                break;
            case SystemMediaTransportControlsButton.Next:
                SendAction("next");
                break;
            case SystemMediaTransportControlsButton.Previous:
                SendAction("previous");
                break;
            case SystemMediaTransportControlsButton.Stop:
                SendAction("stop");
                break;
        }
    }

    static void ApplyArtwork(string dataUrl)
    {
        string key = dataUrl == null ? "" : dataUrl;
        if (key.Length > 512) key = key.Substring(0, 512) + ":" + dataUrl.Length;
        if (key == artworkKey) return;
        artworkKey = key;

        try
        {
            if (string.IsNullOrEmpty(dataUrl))
            {
                smtc.DisplayUpdater.Thumbnail = null;
                smtc.DisplayUpdater.Update();
                return;
            }
            int comma = dataUrl.IndexOf(',');
            if (comma < 0) return;
            string metadata = dataUrl.Substring(0, comma);
            string bytes = dataUrl.Substring(comma + 1);
            string extension = ".jpg";
            if (metadata.IndexOf("png") >= 0) extension = ".png";
            else if (metadata.IndexOf("webp") >= 0) extension = ".webp";

            byte[] buffer = Convert.FromBase64String(bytes);
            string file = Path.Combine(Path.GetTempPath(), "flb-smtc-artwork" + extension);
            File.WriteAllBytes(file, buffer);
            // The file stays until the next cover: Windows reads the
            // thumbnail after Update() returns.
            string previousFile = artworkFile;
            artworkFile = file;
            if (!string.IsNullOrEmpty(previousFile) && previousFile != file)
            {
                try { File.Delete(previousFile); } catch (Exception) { }
            }
            // Built from the file itself: a stream reference built from a
            // file URI is accepted but silently dropped by the shell.
            Windows.Storage.StorageFile storageFile =
                WaitWinRt(Windows.Storage.StorageFile.GetFileFromPathAsync(file));
            smtc.DisplayUpdater.Thumbnail = RandomAccessStreamReference.CreateFromFile(storageFile);
            smtc.DisplayUpdater.Update();
        }
        catch (Exception error)
        {
            Emit("{\"type\":\"log\",\"msg\":\"artwork " + Escape(error.Message) + "\"}");
        }
    }

    static void ApplyTimeline()
    {
        try
        {
            SystemMediaTransportControlsTimelineProperties timeline = new SystemMediaTransportControlsTimelineProperties();
            timeline.StartTime = TimeSpan.Zero;
            double position = positionSeconds;
            double duration = durationSeconds;
            if (duration <= 0) duration = position;
            timeline.Position = TimeSpan.FromSeconds(Math.Max(0, Math.Min(position, duration)));
            timeline.EndTime = TimeSpan.FromSeconds(Math.Max(0, duration));
            smtc.UpdateTimelineProperties(timeline);
        }
        catch (Exception error)
        {
            Emit("{\"type\":\"log\",\"msg\":\"timeline " + Escape(error.Message) + "\"}");
        }
    }

    static void ApplyStatus()
    {
        try
        {
            smtc.PlaybackStatus = playing
                ? MediaPlaybackStatus.Playing
                : (string.IsNullOrEmpty(title) ? MediaPlaybackStatus.Closed : MediaPlaybackStatus.Paused);
        }
        catch (Exception error)
        {
            Emit("{\"type\":\"log\",\"msg\":\"status " + Escape(error.Message) + "\"}");
        }
    }

    static void HandleUpdate(System.Collections.Generic.Dictionary<string, object> payload)
    {
        lock (Gate)
        {
            title = PayloadString(payload, "title");
            artist = PayloadString(payload, "artist");
            album = PayloadString(payload, "album");
            positionSeconds = PayloadNumber(payload, "position");
            durationSeconds = PayloadNumber(payload, "duration");
            playing = payload.ContainsKey("playing") && payload["playing"] is bool && (bool)payload["playing"];
            lastTickUtc = DateTime.UtcNow;

            try
            {
                SystemMediaTransportControlsDisplayUpdater updater = smtc.DisplayUpdater;
                // Assigning the type wipes everything the updater holds, so it
                // is only set once: otherwise every resync would drop the cover
                // and the unchanged artwork key would not bring it back.
                if (updater.Type != MediaPlaybackType.Music)
                {
                    updater.Type = MediaPlaybackType.Music;
                }
                updater.MusicProperties.Title = title;
                updater.MusicProperties.Artist = artist;
                updater.MusicProperties.AlbumTitle = album;
                updater.Update();
            }
            catch (Exception error)
            {
                Emit("{\"type\":\"log\",\"msg\":\"display " + Escape(error.Message) + "\"}");
            }

            // The cover travels only when it changed: Windows keeps the
            // thumbnail until a new one arrives, and a missing key means
            // "keep the cover that is already published".
            if (payload.ContainsKey("artwork")) ApplyArtwork(PayloadString(payload, "artwork"));
            ApplyStatus();
            ApplyTimeline();
        }
    }

    static void HandleClear()
    {
        lock (Gate)
        {
            title = "";
            artist = "";
            album = "";
            playing = false;
            positionSeconds = 0;
            durationSeconds = 0;
            artworkKey = "";
            try
            {
                smtc.DisplayUpdater.ClearAll();
                smtc.DisplayUpdater.Update();
            }
            catch (Exception) { }
            ApplyStatus();
            ApplyTimeline();
        }
    }

    static string PayloadString(System.Collections.Generic.Dictionary<string, object> payload, string key)
    {
        if (!payload.ContainsKey(key) || payload[key] == null) return "";
        return payload[key] as string ?? payload[key].ToString();
    }

    static double PayloadNumber(System.Collections.Generic.Dictionary<string, object> payload, string key)
    {
        if (!payload.ContainsKey(key) || payload[key] == null) return 0;
        try { return Convert.ToDouble(payload[key]); }
        catch (Exception) { return 0; }
    }

    static void TickLoop()
    {
        while (true)
        {
            System.Threading.Thread.Sleep(500);
            lock (Gate)
            {
                if (!playing) continue;
                DateTime now = DateTime.UtcNow;
                double elapsed = (now - lastTickUtc).TotalSeconds;
                lastTickUtc = now;
                positionSeconds += elapsed;
                if (durationSeconds > 0 && positionSeconds > durationSeconds)
                    positionSeconds = durationSeconds;
                ApplyTimeline();
            }
        }
    }

    static void Main(string[] args)
    {
        // The player passes its own path: that is the icon the shell draws
        // beside the name on the media card and in the toasts.
        if (args.Length > 0 && File.Exists(args[0])) PlayerIcon = args[0];

        try
        {
            // Before any media source is published: the SMTC session of this
            // process is named after the process AppUserModelID.
            SetCurrentProcessExplicitAppUserModelID(AppId);
        }
        catch (Exception) { }
        // The shell registration does not have to hold up the first update.
        System.Threading.Thread identify = new System.Threading.Thread(IdentifyApp);
        identify.IsBackground = true;
        identify.Start();

        try
        {
            Console.InputEncoding = Encoding.UTF8;
            Console.OutputEncoding = Encoding.UTF8;
        }
        catch (Exception) { }

        try
        {
            player = new MediaPlayer();
            // The app owns playback: every command is forwarded instead of
            // being executed by the MediaPlayer (which has no source).
            // The CommandManager stays on because the Windows seek bar only
            // reports through it, and the position behaviour must be forced
            // to Always: with the default Auto rule Windows accepts the seek
            // but never raises the event.
            player.CommandManager.PositionBehavior.EnablingRule = MediaCommandEnablingRule.Always;
            smtc = player.SystemMediaTransportControls;
            smtc.IsEnabled = true;
            smtc.IsPlayEnabled = true;
            smtc.IsPauseEnabled = true;
            smtc.IsStopEnabled = true;
            smtc.IsNextEnabled = true;
            smtc.IsPreviousEnabled = true;
            smtc.PlaybackStatus = MediaPlaybackStatus.Closed;
            smtc.ButtonPressed += OnButton;
            player.CommandManager.PositionReceived += OnSeek;
        }
        catch (Exception error)
        {
            Emit("{\"type\":\"log\",\"msg\":\"init " + Escape(error.Message) + "\"}");
            return;
        }

        System.Threading.Thread ticker = new System.Threading.Thread(TickLoop);
        ticker.IsBackground = true;
        ticker.Start();

        Emit("{\"type\":\"ready\"}");

        string line;
        while ((line = Console.ReadLine()) != null)
        {
            if (string.IsNullOrEmpty(line.Trim())) continue;
            try
            {
                System.Collections.Generic.Dictionary<string, object> payload =
                    Json.DeserializeObject(line) as System.Collections.Generic.Dictionary<string, object>;
                if (payload == null) continue;
                string type = PayloadString(payload, "type");
                if (type == "update") HandleUpdate(payload);
                else if (type == "clear") HandleClear();
            }
            catch (Exception error)
            {
                Emit("{\"type\":\"log\",\"msg\":\"input " + Escape(error.Message) + "\"}");
            }
        }

        try { smtc.IsEnabled = false; } catch (Exception) { }
    }
}
