<img align="right" src="public/assets/companions.webp" width="320" alt="A coder in a pink hoodie working with her robot companion">

# BrumGPT Code Studio

A personal AI coding assistant for girls who code. Bring a bug, a tricky concept or an idea for a first project. You can ask follow-up questions, copy code and return to past conversations.

**Try it** · Choose **Debug a Python loop** to investigate an `IndexError`. Or open **Practice** to predict what a short snippet prints before revealing the answer.

<br clear="right">

## Run locally

Install Node.js 22 or later. Open a terminal in this directory and run

```sh
npm start
```

Open [localhost:3000](http://localhost:3000). There are no third-party packages to install. The server listens on the loopback interface. Stop it with **Ctrl+C**.

## Choose how to chat

- **OpenRouter** — Choose **Connect AI → Connect OpenRouter**. Check the suggested one-day expiry and $0.01 key limit before approving. The studio requests `openrouter/free` for each reply. Availability and response speed vary. Return to the editor and press **Ask BrumGPT** when you are ready.
- **On-device AI** — If the browser offers a compatible language model, choose it under **Connect AI**. The local model is set up for English. A first download can be several GB and requires your approval.
- **Practice** — Try six short challenges across Python, JavaScript, SQL, Java and Haskell. These work without an AI account.

For a local server with an existing OpenRouter key, copy `.env.example` to `.env` and set `OPENROUTER_API_KEY` there. Start the server with `node --env-file=.env server.js`. Keep this file private. To stop using that key, stop the process and restart without the environment variable.

## Studio controls

| Mode | What to expect |
| --- | --- |
| Ask | A direct answer with an example when useful |
| Debug | The likely cause, a small fix and a test |
| Explain | A step-by-step explanation of a snippet or idea |
| Build | A small first implementation and a way to check it |

Use **Enter** to send a single-line question in Ask. **Shift+Enter** inserts a line break. For multiline code, use **⌘+Enter** on Mac or **Ctrl+Enter** on Windows and Linux to send. **⌘/Ctrl+K** opens History. **Stop** cancels the current response, marks any partial output and keeps your question for another try.

## Data and privacy

The browser stores up to 60 conversations, your preferences and your practice progress in local storage. The profile menu lets you change your greeting, language and model connection. Delete a chat from **History**. Clearing site data removes the local history and settings.

OpenRouter receives your question and up to six recent completed exchanges from the current chat, including code, through the studio server. A model provider processes those messages. Switching a chat from on-device AI to OpenRouter can therefore send earlier local exchanges. Review [OpenRouter’s privacy policy](https://openrouter.ai/privacy) and your provider settings before sending code. Remove keys and personal details first.

The authorisation flow uses PKCE. A temporary copy of the draft is stored in the current tab during the redirect. The application saves the returned credential in an HttpOnly cookie for up to one day. **Disconnect** clears that credential in the current browser. Use [OpenRouter key settings](https://openrouter.ai/settings/keys) to revoke it with the provider. The optional local environment key is read only by the server.

Generated code is displayed as text. The studio never executes it. Review and test suggestions before adding them to a project.

## Tests

```sh
npm test
```

The Node test suite uses local fixtures for streaming, connection handling, cancellation, context selection, text formatting and practice progress. It needs no API key or network connection.

## Project structure

- `server.js` runs the local HTTP server and serves the public assets.
- `src/assistant.js` handles authorisation, prompt validation and streaming requests.
- `public/app.js` manages the editor, conversation history, practice and settings.
- `public/engine.js` reads the response stream and manages the optional device model.
- `public/lessons.js` contains the exercises, starter prompts and interface translations.
- `public/assets/` contains the companion illustration, robot icon and DM Sans fonts. The font licence is in [OFL.txt](public/assets/OFL.txt).
