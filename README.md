<div align="center">
  <img src="public/assets/companions.webp" width="380" alt="A coder in a pink hoodie working with her robot companion">

  <h1>Koda Code Studio</h1>
  <p><strong>Code with confidence. Learn at your own pace.</strong></p>
  <p>An AI-powered coding companion designed for girls and women in technology.</p>
  <p><a href="https://koda.bham.team/"><strong>Explore the university-hosted Koda project</strong></a> · <a href="#run-locally">Run this repository locally</a></p>

  <img src="https://img.shields.io/badge/JavaScript-ES%20Modules-F7DF1E?logo=javascript&logoColor=black" alt="JavaScript">
  <img src="https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white" alt="Node.js 22+">
  <img src="https://img.shields.io/badge/AI-OpenRouter-DB91B7" alt="OpenRouter AI">
  <img src="https://img.shields.io/badge/Practice-Offline-E8A0BF" alt="Offline practice">
</div>

## About the project

Koda is a coding studio that combines conversational AI with hands-on programming practice. Its goal is to make learning to code feel more approachable, particularly for girls and women building confidence in computer science.

Rather than simply returning a solution, Koda provides dedicated ways to investigate bugs, understand unfamiliar concepts and turn project ideas into manageable first steps.

I developed Koda as part of my broader university AI project work at the University of Birmingham. This public repository contains the standalone JavaScript/Node.js edition of the studio. The university-hosted application linked above may differ in features and implementation; the technical documentation below describes this repository.

## Key features

| Feature | What it does |
| --- | --- |
| AI coding companion | Streamed responses with conversational follow-up questions and copyable code |
| Four learning modes | Ask questions, debug errors, explain concepts and build small projects |
| Programming practice | Six short exercises across Python, JavaScript, SQL, Java and Haskell, available without an AI account |
| Learning progress | Stores practice progress and preferences in the browser |
| Conversation history | Revisit and delete previous conversations; up to 60 chats are stored locally |
| Flexible AI connections | OpenRouter integration and optional on-device AI in compatible browsers |
| Responsive interaction | Cancel an active response and retain partial output and the original question |

## How it works

```mermaid
flowchart TD
    U[User] --> UI[Browser coding studio]
    UI --> P[Practice exercises]
    UI --> L[Local storage]
    UI --> D[Optional on-device AI]
    UI --> S[Node.js HTTP server]
    S --> A[Prompt validation and streaming]
    A --> O[OpenRouter model provider]
    O --> A
    A --> UI
```

## Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | HTML, CSS, JavaScript ES modules |
| Backend | Node.js 22+, native HTTP server |
| AI integration | OpenRouter, streamed responses, optional browser language model |
| Authentication | OpenRouter PKCE authorisation, HttpOnly credential cookie |
| Persistence | Browser local storage |
| Testing | Node.js built-in test runner and local fixtures |
| Development | Git and GitHub |

The standalone edition uses native Node.js and browser APIs without third-party npm dependencies.

## Try a learning workflow

1. Open the studio and select **Debug a Python loop** to investigate an `IndexError`.
2. Connect an AI provider to ask a follow-up question, or choose **Practice** to learn without connecting an account.
3. Predict the output of a short code snippet, reveal the explanation and review your practice progress.

## Engineering highlights

- Designed a browser-based interface with separate learning modes and conversation management.
- Integrated AI response streaming, cancellation and bounded conversational context.
- Implemented a local practice experience that remains usable without an external AI service.
- Included privacy-aware credential handling and documented how conversation data is processed.
- Added automated tests covering AI request handling, streaming, formatting and practice behaviour.

## Run locally

Install Node.js 22 or later. Open a terminal in this directory and run

```sh
npm start
```

Open [localhost:3000](http://localhost:3000). There are no third-party packages to install. The server listens on the loopback interface. Stop it with **Ctrl+C**.

## Choose how to chat

- **OpenRouter** — Choose **Connect AI → Connect OpenRouter**. Check the suggested one-day expiry and $0.01 key limit before approving. The studio requests `openrouter/free` for each reply. Availability and response speed vary. Return to the editor and press **Ask Koda** when you are ready.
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

The browser stores up to 60 conversations, your preferences and your practice progress in local storage. The profile menu lets you change your greeting and model connection. Delete a chat from **History**. Clearing site data removes the local history and settings.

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

## Author

**Shabnam Ibrahimli** — Artificial Intelligence and Computer Science student, University of Birmingham.

[GitHub profile](https://github.com/shabnam-ib) · [Koda university project](https://koda.bham.team/)
