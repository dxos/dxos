//
// Copyright 2026 DXOS.org
//

// Runs in the desktop webview before the app's own scripts (`TAURI_WEBDRIVER_INIT_SCRIPT`). WKWebView has no fake
// capture devices, and the real ones raise a macOS permission prompt, so the camera is a drawn canvas and the
// microphone a tone. Only capture is replaced: the tracks are published by the real SDK.
(() => {
  // The prototype, since WebKit may collect an idle `navigator.mediaDevices` and hand out a new one without the patch.
  const mediaDevices = globalThis.MediaDevices?.prototype;
  if (!mediaDevices) {
    return;
  }

  const devices = [
    { kind: 'videoinput', deviceId: 'synthetic-camera', groupId: 'synthetic', label: 'Synthetic camera' },
    { kind: 'audioinput', deviceId: 'synthetic-microphone', groupId: 'synthetic', label: 'Synthetic microphone' },
  ];

  const createVideoTrack = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const context = canvas.getContext('2d');
    let frame = 0;
    const draw = () => {
      context.fillStyle = `hsl(${frame % 360} 80% 50%)`;
      context.fillRect(0, 0, canvas.width, canvas.height);
      frame += 5;
    };
    draw();
    const [track] = canvas.captureStream(15).getVideoTracks();
    const timer = setInterval(() => (track.readyState === 'ended' ? clearInterval(timer) : draw()), 66);
    return track;
  };

  const createAudioTrack = () => {
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const destination = context.createMediaStreamDestination();
    oscillator.connect(destination);
    oscillator.start();
    void context.resume();
    return destination.stream.getAudioTracks()[0];
  };

  mediaDevices.enumerateDevices = async () => devices.map((device) => ({ ...device, toJSON: () => device }));
  mediaDevices.getUserMedia = async (constraints) =>
    new MediaStream([
      ...(constraints?.video ? [createVideoTrack()] : []),
      ...(constraints?.audio ? [createAudioTrack()] : []),
    ]);
})();
