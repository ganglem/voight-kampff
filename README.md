# Voight-Kampff

![Curved CRT display with an animated eye, three simulated vital signs and the first empathy question](docs/screenshots/landing.png)

A fictional empathy test built with React, TypeScript, Vite and WebGL. Both startup options serve http://localhost:3000/. Run one at a time. No environment file or API key is required.

## Run on the host

Install Node.js 24 with npm. From the repository root, run

```sh
npm ci
npm run dev
```

Open http://localhost:3000/ and press Ctrl+C in the terminal to stop. To check types and build, run `npm run build`. Run `npm run preview` to test that build on the same port.

## Docker Compose

Install Docker Desktop or Docker Engine with Compose v2. From the repository root, run

```sh
docker compose up --build
```

Open http://localhost:3000/. The local Compose file builds the Dockerfile and maps `127.0.0.1:3000:8080` to nginx. Set `PORT` to override the host port. Stop and remove the container from a second terminal with

```sh
docker compose down
```

The separate production template uses the external Traefik network and requires a confirmed bare domain in `DOMAIN`. Nginx listens on port 8080 inside the container and uses writable temporary storage under /tmp.

## Controls

Camera support requires a secure context such as localhost or HTTPS. Only relative face position drives the animated iris. No video, personal data or answers are transmitted or saved. The vital signs and test result are fictional.

Answer with 1, 2 or 3. Press S for sound, C for camera, X to recenter while tracking, F for fullscreen, and R to restart. Move the pointer to show the shortcuts. After a test, Enter starts a new one.

## Source

The React entry point is `src/main.tsx`. Edit the question bank in `src/questions.ts`. The rendering, optics, camera and audio modules live in `src/`. Static assets and the local TensorFlow.js runtime are in `public/`. Vite generates `dist/` on build.

React and React DOM use the MIT license. Share Tech Mono uses the OFL. TensorFlow.js and BlazeFace use Apache 2.0. Bundled asset licenses are in public/fonts and public/tracking. The close-up eye is an original generated asset.
