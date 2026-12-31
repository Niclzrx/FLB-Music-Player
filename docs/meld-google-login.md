# Login Google no Meld para desktop

O login usa o navegador padrão e a API oficial YouTube Data com acesso somente de leitura. Ative a YouTube Data API v3 no Google Cloud e crie um cliente OAuth do tipo **Aplicativo para computador**. Configure a tela de consentimento e os usuários de teste conforme o estado de publicação do projeto.

Antes de iniciar o FLB Music, configure as variáveis de ambiente `FLB_GOOGLE_CLIENT_ID` e `FLB_GOOGLE_CLIENT_SECRET` com os valores do cliente desktop. O aplicativo solicita autorização pelo navegador e recebe o retorno em uma porta local temporária. Não compartilhe cookies ou tokens.

As playlists disponíveis são as retornadas pela YouTube Data API. A API não fornece toda a biblioteca pessoal do YouTube Music. A sessão OAuth fica em memória e precisa ser renovada com novo login após expirar ou fechar o aplicativo.
