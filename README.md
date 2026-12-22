# Voight-Kampff

A fictional empathy test built with React, TypeScript, Vite and WebGL. Use Node.js 24 and npm.

    npm ci
    npm run dev

Open http://localhost:3000/. Development, preview and local Compose share this port, so run one at a time. Run the strict type check and production build with `npm run build`. Use `npm run preview` to test that build.

## Docker Compose

    docker compose up --build -d

Visit http://localhost:3000/ or change the host port with the PORT environment variable. The container serves the static build through nginx. Stop it with `docker compose down`. For remote camera access use HTTPS through a reverse proxy.

The separate production template uses the external Traefik network and requires a confirmed bare domain in `DOMAIN`. Nginx listens on port 8080 inside the container and uses writable temporary storage under /tmp.

## Controls

Camera support requires a secure context such as localhost or HTTPS. Only relative face position drives the animated iris. No video, personal data or answers are transmitted or saved. The vital signs and test result are fictional.

Answer with 1, 2 or 3. Press S for sound, C for camera, X to recenter while tracking, F for fullscreen, and R to restart. Move the pointer to show the shortcuts. After a test, Enter starts a new one.

## Source

The React entry point is `src/main.tsx`. Edit the question bank in `src/questions.ts`. The rendering, optics, camera and audio modules live in `src/`. Static assets and the local TensorFlow.js runtime are in `public/`. Vite generates `dist/` on build.

React and React DOM use the MIT license. Share Tech Mono uses the OFL. TensorFlow.js and BlazeFace use Apache 2.0. Bundled asset licenses are in public/fonts and public/tracking. The close-up eye is an original generated asset.
