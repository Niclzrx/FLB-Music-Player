import axios from "axios";
import { TrackType } from "@/types";
import { detectImageFormat, writeCoverArt } from "./coverArt";

function normalize(text: string): string {
  return (text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

interface WantedInfo {
  album: string;
  artist: string;
  title: string;
}

interface CoverOption {
  url: string;
  title: string;
  artist: string;
  album: string;
  score: number;
}

/**
 * Rates how well a search result fits the track. Prioriza correspondência
 * exata de artista e título para evitar trazer música de outro artista.
 */
function scoreResult(item: any, wanted: WantedInfo): number {
  if (!item || !item.album) return 0;

  const albumName = normalize(item.album.title);
  const artistName = normalize(
    item.artist ? item.artist.name : item.album.artist ? item.album.artist.name : ""
  );
  const trackTitle = normalize(item.title);
  let score = 0;

  if (wanted.album) {
    if (albumName === wanted.album) score += 4;
    else if (albumName.includes(wanted.album) || wanted.album.includes(albumName)) {
      score += 2;
    }
  }

  if (wanted.artist) {
    // Correspondência exata de artista vale muito para evitar erro de artista
    if (artistName === wanted.artist) score += 6;
    else if (artistName && (artistName.includes(wanted.artist) || wanted.artist.includes(artistName))) {
      score += 3;
    }
  }

  if (wanted.title) {
    if (trackTitle === wanted.title) score += 6;
    else if (trackTitle.includes(wanted.title) || wanted.title.includes(trackTitle)) {
      score += 3;
    }
    if (albumName === wanted.title) score += 3;
    else if (albumName.includes(wanted.title) || wanted.title.includes(albumName)) {
      score += 1;
    }
  }

  return score;
}

function pickBestResult(results: any[], wanted: WantedInfo): any | null {
  let best: any = null;
  let bestScore = 0;

  for (const item of results) {
    const score = scoreResult(item, wanted);
    if (score > bestScore) {
      best = item;
      bestScore = score;
    }
  }

  // Exigir score mínimo mais alto para evitar correspondências erradas
  if (best && bestScore >= 5) return best;

  return null;
}

/**
 * Busca múltiplas opções de capa online para o usuário escolher com prévia.
 * Retorna até 5 opções ordenadas por relevância.
 */
export async function searchOnlineCoverOptions(
  track: TrackType
): Promise<CoverOption[]> {
  const clean = (value: string) => {
    const trimmed = (value || "").trim();
    return trimmed.toLowerCase() === "unknown" ? "" : trimmed;
  };

  const artist = clean(track.artist || "");
  const album = clean(track.album || "");
  const title = clean(track.defaultTitle || track.title || "");

  // "Bring Me To Life (Official Video) ft. Paul McCoy" -> "Bring Me To Life"
  const simpleTitle = title
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\b(feat|ft|featuring)\.?\s.*$/i, " ")
    .replace(/\s+/g, " ")
    .trim();

  const wanted: WantedInfo = {
    album: normalize(album),
    artist: normalize(artist.split(/,|&|\bfeat\.?\b|\bft\.?\b|\bwith\b|\bx\b/i)[0] || ""),
    title: normalize(simpleTitle || title),
  };

  const artistParts = artist
    .split(/,|&|\bfeat\.?\b|\bft\.?\b|\bwith\b|\bx\b/i)
    .map((part) => part.trim())
    .filter((part) => part && part !== "unknown");

  const searches: { query: string; title: string }[] = [];
  for (const part of artistParts) {
    if (album) {
      searches.push({ query: `${part} ${album}`, title: wanted.title });
    }
    if (simpleTitle) {
      searches.push({ query: `${part} ${simpleTitle}`, title: wanted.title });
    }
  }
  if (album) {
    searches.push({ query: album, title: wanted.title });
  }
  if (simpleTitle) {
    searches.push({ query: simpleTitle, title: normalize(simpleTitle) });
  }
  if (title && title !== simpleTitle) {
    searches.push({ query: title, title: wanted.title });
  }

  const optionsMap = new Map<string, CoverOption>();

  for (const search of searches) {
    const query = search.query;
    try {
      const response = await axios.get(
        `https://api.deezer.com/search?q=${encodeURIComponent(query)}`,
        { timeout: 10000 }
      );
      const results =
        response.data && response.data.data ? response.data.data : [];
      if (!results.length) continue;

      for (const item of results) {
        const match = pickBestResult([item], { ...wanted, title: search.title });
        if (!match || !match.album) continue;

        const coverUrl = match.album.cover_xl || match.album.cover_big;
        if (!coverUrl) continue;

        const score = scoreResult(item, { ...wanted, title: search.title });
        const key = coverUrl;
        if (!optionsMap.has(key) || score > optionsMap.get(key)!.score) {
          optionsMap.set(key, {
            url: coverUrl,
            title: match.title || "",
            artist: match.artist ? match.artist.name : "",
            album: match.album.title || "",
            score,
          });
        }
      }
    } catch (error) {
      console.log("Could not search cover art for", query, error.message);
    }
  }

  const options = Array.from(optionsMap.values()).sort((a, b) => b.score - a.score);
  return options.slice(0, 5);
}

/**
 * Searches the cover art of a track online. Used for the tracks that do not
 * carry any embedded picture. (kept for backward compatibility)
 */
export async function fetchOnlineCoverArt(track: TrackType): Promise<string> {
  const options = await searchOnlineCoverOptions(track);
  if (!options.length) return "";

  const best = options[0];
  try {
    const imageResponse = await axios.get(best.url, {
      responseType: "arraybuffer",
      timeout: 15000,
    });
    const imageBuffer = Buffer.from(imageResponse.data);
    if (detectImageFormat(imageBuffer) === "unknown") {
      console.log("The downloaded cover is not a valid image");
      return "";
    }
    return await writeCoverArt(track.fileLocation, imageBuffer);
  } catch (error) {
    console.log("Could not fetch the cover art of", track.fileLocation);
    return "";
  }
}

/**
 * Busca capa online especificamente por título+artista, ignorando qualquer
 * capa embutida. Usado quando o usuário quer capas DIFERENTES para faixas
 * que compartilhavam a mesma capa errada.
 * O scoring é mais rígido: exige correspondência de artista e título para
 * evitar trazer música de outro artista.
 */
export async function fetchOnlineCoverArtByTitleArtist(track: TrackType): Promise<string> {
  const clean = (value: string) => {
    const trimmed = (value || "").trim();
    return trimmed.toLowerCase() === "unknown" ? "" : trimmed;
  };

  const artist = clean(track.artist || track.defaultArtist || "");
  const title = clean(track.defaultTitle || track.title || track.fileName || "");

  if (!artist && !title) return "";

  // Construir query direta: "artista título"
  const query = `${artist} ${title}`.trim();

  try {
    const response = await axios.get(
      `https://api.deezer.com/search?q=${encodeURIComponent(query)}`,
      { timeout: 10000 }
    );
    const results =
      response.data && response.data.data ? response.data.data : [];
    if (!results.length) return "";

    const wantedArtist = normalize(artist);
    const wantedTitle = normalize(title);

    let bestMatch: any = null;
    let bestScore = 0;

    for (const item of results) {
      if (!item || !item.album) continue;

      const itemArtist = normalize(
        item.artist ? item.artist.name : item.album.artist ? item.album.artist.name : ""
      );
      const itemTitle = normalize(item.title);
      const itemAlbum = normalize(item.album.title);

      let score = 0;

      // Artista exato vale muito
      if (wantedArtist && itemArtist === wantedArtist) score += 8;
      else if (wantedArtist && itemArtist && (itemArtist.includes(wantedArtist) || wantedArtist.includes(itemArtist))) {
        score += 4;
      }

      // Título exato vale muito
      if (wantedTitle && itemTitle === wantedTitle) score += 8;
      else if (wantedTitle && itemTitle && (itemTitle.includes(wantedTitle) || wantedTitle.includes(itemTitle))) {
        score += 4;
      }

      // Álbum também conta se houver
      if (score >= 12) {
        // Muito provável que seja a música certa
        bestMatch = item;
        bestScore = score;
        break;
      } else if (score > bestScore && score >= 8) {
        bestMatch = item;
        bestScore = score;
      }
    }

    if (!bestMatch || bestScore < 8) return "";

    const coverUrl = bestMatch.album.cover_xl || bestMatch.album.cover_big;
    if (!coverUrl) return "";

    const imageResponse = await axios.get(coverUrl, {
      responseType: "arraybuffer",
      timeout: 15000,
    });
    const imageBuffer = Buffer.from(imageResponse.data);
    if (detectImageFormat(imageBuffer) === "unknown") {
      console.log("The downloaded cover is not a valid image");
      return "";
    }
    return await writeCoverArt(track.fileLocation, imageBuffer);
  } catch (error) {
    console.log("Could not fetch cover by title+artist for", track.fileLocation);
    return "";
  }
}
