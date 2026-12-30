// The camera bubble shown on the recorded screen (so the screen recording includes it). Drag it anywhere.
const q = new URLSearchParams(location.search); document.body.className = q.get('shape') || 'circle';
const device = q.get('device');
navigator.mediaDevices.getUserMedia({ video: { ...(device ? { deviceId: { exact: device } } : {}), width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: false })
  .then((s) => { document.getElementById('v').srcObject = s; })
  .catch((e) => { const m = document.getElementById('msg'); m.style.display = 'grid'; m.textContent = 'Camera unavailable: ' + (e.name === 'NotReadableError' ? 'it is used by another app' : e.name === 'NotAllowedError' ? 'blocked in Windows privacy settings' : e.message); });
