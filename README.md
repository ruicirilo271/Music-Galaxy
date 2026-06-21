# iTunes Albums + YouTube Player Super Deus

Aplicação Flask para:

- Pesquisar artista pelo nome.
- Buscar artistas, álbuns e faixas no iTunes Search API.
- Clicar num álbum e ver as músicas.
- Clicar numa música para a app procurar no YouTube via YouTube Data API.
- Tocar no player fixo no rodapé usando o player embutido do YouTube.
- Ouvir o álbum inteiro em sequência.
- Criar playlists com músicas escolhidas.
- Guardar playlists no `localStorage` do navegador.

## Importante

Esta app não baixa músicas do YouTube. Ela usa a YouTube Data API para encontrar vídeos e o IFrame Player oficial para tocar.

## Estrutura

```txt
api/index.py
app.py
templates/index.html
static/script.js
static/style.css
requirements.txt
vercel.json
.env.example
```

## Correr no PC

1. Instalar dependências:

```bash
pip install -r requirements.txt
```

2. Definir a API key do YouTube:

### Windows PowerShell

```powershell
$env:YOUTUBE_API_KEY="A_TUA_KEY_AQUI"
python app.py
```

### CMD

```cmd
set YOUTUBE_API_KEY=A_TUA_KEY_AQUI
python app.py
```

3. Abrir:

```txt
http://127.0.0.1:5000
```

## Publicar no Vercel

No painel do Vercel, cria esta variável de ambiente:

```txt
YOUTUBE_API_KEY=A_TUA_KEY_AQUI
```

Opcional:

```txt
ITUNES_COUNTRY=PT
```

Depois faz Redeploy.

## Criar YouTube API Key

Google Cloud Console → APIs & Services → Library → ativa YouTube Data API v3 → Credentials → Create API key.

## Notas

- O iTunes não precisa de API key.
- Alguns vídeos do YouTube podem aparecer indisponíveis. A app tenta automaticamente outro resultado.
- O autoplay depende do navegador; normalmente funciona depois do primeiro clique do utilizador.
