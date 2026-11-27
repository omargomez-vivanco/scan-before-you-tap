const get = id => document.getElementById(id);
const video = get('video');
const camera = get('camera');
const status = get('status');
const target = document.querySelector('.target');
const demoUrl = 'https://payments.example.com.qr-check.example/';
const canvas = document.createElement('canvas');
const context = canvas.getContext('2d', { willReadFrequently: true });
const shorteners = new Set(['bit.ly', 'tinyurl.com', 't.co', 'ow.ly', 'buff.ly', 'shorturl.at', 'rb.gy', 'is.gd']);

function inspect(value) {
  const flags = [];
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    return { flags: ['This text is not a complete web URL.'] };
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    return { flags: ['This content uses a non-web link type.'] };
  }

  const parsed = tldts.parse(url.hostname, { allowPrivateDomains: true });
  const host = url.hostname.replace(/\.$/, '');
  if (url.protocol === 'http:') flags.push('This link uses unencrypted HTTP.');
  if (url.username || url.password) flags.push('Text before the @ sign is sign-in information. Check the address after the @ sign.');
  if (parsed.isIp) flags.push('This address uses an IP address instead of a domain.');
  if (host.split('.').some(part => part.startsWith('xn--'))) {
    flags.push('This internationalized hostname can display differently across browsers. Check its spelling.');
  }
  if (shorteners.has(parsed.domain)) flags.push('This is a known link shortener. The final destination is hidden.');
  if ((parsed.subdomain || '').split('.').length > 1) {
    flags.push('Several names appear before the destination domain. Check the highlighted domain before opening the link.');
  }
  return { url, domain: parsed.domain, host, flags };
}

function render(value, { demo = false } = {}) {
  const result = inspect(value);
  get('empty').hidden = true;
  get('details').hidden = false;
  get('domain-label').textContent = result.domain ? 'Destination domain' : result.host ? 'Destination address' : 'Link preview';
  get('demo-label').hidden = !demo;
  get('demo-explanation').hidden = !demo;
  get('domain').textContent = result.domain || result.host || 'No web destination';
  get('payload').textContent = result.url ? result.url.href : value;
  const flags = get('flags');
  flags.hidden = result.flags.length === 0;
  get('no-flags').hidden = !flags.hidden;
  flags.replaceChildren(...result.flags.map(flag => {
    const item = document.createElement('li');
    item.textContent = flag;
    return item;
  }));
  get('note').textContent = result.url
    ? 'This preview checks the URL text. A destination can still be unsafe or redirect elsewhere.'
    : 'Only HTTP and HTTPS links can be opened here.';
  const visit = get('visit');
  visit.hidden = demo || !result.url;
  if (!visit.hidden) visit.href = result.url.href;
  else visit.removeAttribute('href');
}

function decode(source, width, height, maxSize) {
  const scale = Math.min(1, maxSize / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(pixels.data, pixels.width, pixels.height)?.data;
}

let stream;
let timer;
let session = 0;
let active = false;
let highlightTimer;

function highlightDetection() {
  clearTimeout(highlightTimer);
  target.classList.add('detected');
  highlightTimer = setTimeout(() => target.classList.remove('detected'), 650);
}

function stop(message) {
  session += 1;
  active = false;
  clearTimeout(timer);
  target.classList.remove('scanning', 'detected');
  clearTimeout(highlightTimer);
  stream?.getTracks().forEach(track => track.stop());
  stream = undefined;
  video.srcObject = null;
  video.hidden = true;
  get('idle').hidden = false;
  camera.textContent = 'Open camera';
  if (message) status.textContent = message;
}

function scan(id) {
  if (id !== session) return;
  const hasFrame = video.readyState >= 2 && video.videoWidth > 0;
  target.classList.toggle('scanning', hasFrame);
  if (hasFrame) {
    const value = decode(video, video.videoWidth, video.videoHeight, 840);
    if (value) {
      stop('QR code read. Camera stopped.');
      highlightDetection();
      render(value);
      return;
    }
  }
  timer = setTimeout(() => scan(id), 180);
}

camera.addEventListener('click', async () => {
  if (active) {
    stop('Camera stopped.');
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    status.textContent = 'Live camera needs HTTPS or localhost. You can also scan a photo.';
    return;
  }
  const id = ++session;
  target.classList.remove('detected');
  clearTimeout(highlightTimer);
  active = true;
  camera.textContent = 'Stop camera';
  status.textContent = 'Waiting for camera permission…';
  try {
    let candidate;
    try {
      candidate = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: 'environment' } }, audio: false });
    } catch (error) {
      if (id !== session) return;
      if (error.name !== 'OverconstrainedError' && error.name !== 'NotFoundError') throw error;
      candidate = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }
    if (id !== session) {
      candidate.getTracks().forEach(track => track.stop());
      return;
    }
    stream = candidate;
    candidate.getVideoTracks()[0].addEventListener('ended', () => {
      if (id === session) stop('Camera disconnected.');
    });
    video.srcObject = stream;
    video.hidden = false;
    await video.play();
    if (id !== session) return;
    get('idle').hidden = true;
    status.textContent = 'Looking for a QR code…';
    scan(id);
  } catch (error) {
    if (id === session) {
      stop(error.name === 'NotAllowedError'
        ? 'Camera access was denied. Allow it in browser settings or scan a photo.'
        : 'Could not start the camera. Try scanning a photo.');
    }
  }
});

get('upload').addEventListener('click', () => get('photo').click());
get('photo').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = '';
  get('details').hidden = true;
  get('empty').hidden = false;
  const visit = get('visit');
  visit.hidden = true;
  visit.removeAttribute('href');
  stop('Reading photo…');
  const id = session;
  const localUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = localUrl;
    await image.decode();
    if (id !== session) return;
    const value = decode(image, image.naturalWidth, image.naturalHeight, 1600);
    status.textContent = value ? 'QR code read from photo.' : 'No QR code found. Try a closer, clearer photo.';
    if (value) {
      highlightDetection();
      render(value);
    }
  } catch {
    if (id === session) status.textContent = 'Could not read that image. Try a PNG or JPEG.';
  } finally {
    URL.revokeObjectURL(localUrl);
  }
});

get('paste').addEventListener('submit', event => {
  event.preventDefault();
  stop('Pasted link checked.');
  render(get('url').value);
});
get('demo').addEventListener('click', () => {
  stop('Demo link checked.');
  render(demoUrl, { demo: true });
  get('details').focus();
});
window.addEventListener('pagehide', () => stop());
document.addEventListener('visibilitychange', () => {
  if (document.hidden && active) stop('Camera stopped.');
});
