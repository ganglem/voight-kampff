# Voight-Kampff

Run the static React build from dist with a local server.

    python3 -m http.server 8203 --bind 127.0.0.1 --directory dist

Open http://127.0.0.1:8203/ in Safari or Chrome. Camera support requires a secure context such as localhost or HTTPS. Only relative face position drives the animated iris. No video, personal data or answers are transmitted or saved. The vital signs and test result are fictional.

Answer with 1, 2 or 3. Press S for sound, C for camera, X to recenter while tracking, F for fullscreen, and R to restart. Move the pointer to show the shortcuts. After a test, Enter starts a new one.

Edit app.jsx for the React UI, then run the following command at the project root to rebuild dist/app.js with the classic JSX runtime.

    npm install --no-save @babel/core@7 @babel/cli@7 @babel/preset-react@7
    npx babel app.jsx --presets @babel/preset-react --out-file dist/app.js

The other files in dist are editable directly. No build step is needed to serve the included version. The 30 prompts, choices and scores live in dist/questions.js. Each 10-question session produces a score out of 20. The camera and response timer are independent of that score.

The site uses React 18.3.1 and React DOM under MIT, Share Tech Mono under OFL, and TensorFlow.js 4.22 and BlazeFace under Apache 2.0. Licenses are in dist/lib, dist/fonts and dist/tracking. The close-up eye is an original generated asset.
