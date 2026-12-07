# Crown & Check

A static, responsive chess game with an About page, ready for GitHub Pages. Play locally against a computer opponent or pass the board between two players.

## Play locally

Open `index.html` from a local web server (ES modules are not supported by every browser when opened as a `file://` URL). For example:

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000`.

The game uses [chess.js](https://github.com/jhlywa/chess.js) from jsDelivr for legal chess moves. The computer opponent and move sounds run in the browser; no backend or API key is needed.

## Publish on GitHub Pages

1. Push these files to a GitHub repository.
2. In the repository, open **Settings → Pages**.
3. Choose **Deploy from a branch**, select the branch and `/ (root)`, then save.

GitHub Pages will publish the game as a static site.
