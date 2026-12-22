const {
  useState,
  useEffect,
  useRef
} = React;
const TOTAL = 10,
  pad = n => String(n).padStart(2, '0');
const statusLabels = {
  off: 'Auto gaze',
  starting: 'Connecting',
  searching: 'Face camera',
  tracking: 'Head tracking',
  denied: 'Camera blocked · Auto',
  error: 'Camera unavailable · Auto'
};
function shuffle() {
  const items = questions.slice();
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items.slice(0, TOTAL);
}
function Test() {
  const [deck, setDeck] = useState(shuffle),
    [index, setIndex] = useState(0),
    [picked, choose] = useState(null),
    [points, setPoints] = useState(0);
  const [mode, setMode] = useState('off'),
    [sound, audio] = useState(false),
    [full, setFull] = useState(false);
  const lock = useRef(null),
    dialog = useRef();
  const camera = ['starting', 'searching', 'tracking'].includes(mode);
  const current = deck[index];
  function toggleCamera() {
    if (camera) tracker.stop();else tracker.start(optics.look, state => {
      setMode(state);
      optics.follow(state === 'tracking');
      if (state === 'tracking') sfx.camera();
    });
  }
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();else if (document.documentElement.webkitRequestFullscreen) {
        if (document.webkitFullscreenElement) document.webkitExitFullscreen();else document.documentElement.webkitRequestFullscreen();
      } else setFull(!full);
    } catch {
      setFull(!full);
    }
  }
  function answer(i) {
    if (lock.current !== null || !current || dialog.current.open) return;
    choose(i);
    sfx.press();
    optics.react();
    lock.current = setTimeout(() => {
      setPoints(p => p + current.scores[i]);
      choose(null);
      setIndex(index + 1);
      if (index + 1 === TOTAL) {
        sfx.finish();
        tracker.stop();
      } else sfx.scan();
      lock.current = null;
    }, 480);
  }
  function reset() {
    clearTimeout(lock.current);
    lock.current = null;
    dialog.current.close();
    const next = shuffle();
    if (next[0] === current) [next[1], next[0]] = [next[0], next[1]];
    setDeck(next);
    setIndex(0);
    setPoints(0);
    choose(null);
    sfx.scan();
    optics.react();
  }
  useEffect(() => {
    function handle(e) {
      if (e.key === 'Escape') setFull(false);
      if (e.repeat || e.metaKey || e.altKey || e.ctrlKey || dialog.current.open) return;
      const key = e.key.toLowerCase();
      if (['1', '2', '3'].includes(key) && current) answer(+key - 1);else if (key === 'enter' && !current) reset();else if ('scrfx'.includes(key)) document.getElementById('cmd-' + key)?.click();
    }
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  });
  useEffect(() => {
    const change = () => setFull(Boolean(document.fullscreenElement || document.webkitFullscreenElement));
    document.addEventListener('fullscreenchange', change);
    document.addEventListener('webkitfullscreenchange', change);
    return () => {
      tracker.stop();
      clearTimeout(lock.current);
      document.removeEventListener('fullscreenchange', change);
      document.removeEventListener('webkitfullscreenchange', change);
    };
  }, []);
  const result = points >= 14 ? ['Human', 'Your responses suggest a strong emotional connection to others.'] : points >= 9 ? ['Inconclusive', 'Your responses fell between the human and replicant profiles.'] : ['Replicant', 'Your responses favor self-preservation over emotional attachment.'];
  const message = current?.text || result[0].toUpperCase() + '. ' + result[1] + ' Fictional result based on choices.';
  const commands = {
    s: [sound ? 'Sound on' : 'Sound off', () => {
      audio(sfx.setEnabled(!sound));
      if (!sound) sfx.scan();
    }],
    c: [camera ? 'Camera on' : 'Camera off', toggleCamera],
    f: [full ? 'Window' : 'Full', fullscreen],
    r: ['Reset', () => {
      if (index && current) dialog.current.showModal();else reset();
    }]
  };
  if (mode === 'tracking') commands.x = ['Center', () => {
    tracker.center();
    sfx.press();
  }];
  useEffect(() => optics.mount(), []);
  useEffect(() => {
    monitor.update({
      message,
      options: current?.options || ['New test'],
      index,
      points,
      picked,
      mode: statusLabels[mode],
      commands,
      camera,
      full,
      sound
    });
  });
  return /*#__PURE__*/React.createElement("main", {
    className: "terminal",
    "aria-label": "Voight-Kampff empathy test"
  }, /*#__PURE__*/React.createElement("canvas", {
    id: "tube",
    "aria-hidden": "true"
  }), /*#__PURE__*/React.createElement("section", {
    id: "engine"
  }, /*#__PURE__*/React.createElement("canvas", {
    id: "eye"
  }), /*#__PURE__*/React.createElement("canvas", {
    id: "hud"
  }), /*#__PURE__*/React.createElement("canvas", {
    id: "dust"
  }), /*#__PURE__*/React.createElement("span", {
    role: "status"
  }, statusLabels[mode]), /*#__PURE__*/React.createElement("span", {
    id: "coords"
  }), ['Heart rate', 'Respiration', 'Pupil dilation'].map(label => /*#__PURE__*/React.createElement("div", {
    key: label,
    className: "metric",
    "aria-label": label + ' (simulated)'
  }, /*#__PURE__*/React.createElement("strong", null), /*#__PURE__*/React.createElement("canvas", {
    className: "trace"
  }))), /*#__PURE__*/React.createElement("section", {
    className: "screenText",
    "aria-live": "polite"
  }, /*#__PURE__*/React.createElement("h2", null, current ? 'Question ' + pad(index + 1) + ' of 10' : 'Test complete'), /*#__PURE__*/React.createElement("p", {
    className: "prompt"
  }, message), current ? current.options.map((a, i) => /*#__PURE__*/React.createElement("button", {
    id: 'cmd-' + (i + 1),
    className: "answer",
    key: i,
    onClick: () => answer(i)
  }, i + 1, " ", a)) : /*#__PURE__*/React.createElement("button", {
    id: "cmd-enter",
    className: "answer restart",
    onClick: reset
  }, "New test")), Object.entries(commands).map(([id, [label, command]]) => /*#__PURE__*/React.createElement("button", {
    key: id,
    id: 'cmd-' + id,
    onClick: command
  }, label))), /*#__PURE__*/React.createElement("dialog", {
    ref: dialog,
    "aria-label": "Restart test"
  }, /*#__PURE__*/React.createElement("h2", null, "Restart test?"), /*#__PURE__*/React.createElement("p", null, "Your answers will be cleared."), /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("button", {
    className: "control",
    onClick: () => dialog.current.close()
  }, "Cancel"), /*#__PURE__*/React.createElement("button", {
    className: "control",
    onClick: reset
  }, "Restart"))));
}
ReactDOM.createRoot(document.getElementById('root')).render(/*#__PURE__*/React.createElement(Test, null));