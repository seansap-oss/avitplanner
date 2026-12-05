function saveImage(file) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(file);
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function canvasPng(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not create the PNG.')), 'image/png');
  });
}

export async function drawingPng(source, media) {
  const rect = source.getBoundingClientRect();
  if (!rect.width || !rect.height) throw new Error('The drawing viewport is unavailable.');
  const copy = source.cloneNode(true);
  copy.querySelector('#drawing-preview')?.remove();
  copy.querySelectorAll('[data-end], .transform-outline').forEach(node => node.remove());
  copy.querySelectorAll('[data-media-frame]').forEach(node => {
    const url = media.frame(node.dataset.mediaFrame);
    if (url) node.setAttribute('href', url);
  });
  copy.setAttribute('width', Math.round(rect.width));
  copy.setAttribute('height', Math.round(rect.height));
  copy.setAttribute('font-family', 'Segoe UI, sans-serif');
  const markup = new XMLSerializer().serializeToString(copy);
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const output = document.createElement('canvas');
    const scale = Math.min(2, 4096 / Math.max(rect.width, rect.height));
    output.width = Math.round(rect.width * scale);
    output.height = Math.round(rect.height * scale);
    const context = output.getContext('2d');
    context.fillStyle = '#f4f7fa';
    context.fillRect(0, 0, output.width, output.height);
    context.drawImage(image, 0, 0, output.width, output.height);
    return await canvasPng(output);
  } finally { URL.revokeObjectURL(url); }
}

export function showScreenshot(blob, name, view) {
  const file = new File([blob], name + '-' + view + '.png', { type: 'image/png' });
  const panel = document.querySelector('#screenshot-dialog');
  const preview = panel.querySelector('img');
  const notice = panel.querySelector('[role="status"]');
  const url = URL.createObjectURL(file);
  preview.src = url;
  panel.addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
  const share = panel.querySelector('[data-share-image]');
  let canShare = false;
  try { canShare = Boolean(navigator.canShare?.({ files: [file] })); } catch {}
  share.hidden = !canShare;
  share.onclick = async () => {
    try { await navigator.share({ files: [file], title: 'AVITPlanner drawing' }); }
    catch (error) { if (error.name !== 'AbortError') notice.textContent = 'Sharing is unavailable here. Download the PNG and attach it.'; }
  };
  const copy = panel.querySelector('[data-copy-image]');
  copy.hidden = !navigator.clipboard?.write || typeof ClipboardItem === 'undefined';
  copy.onclick = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      notice.textContent = 'Screenshot copied.';
    } catch { notice.textContent = 'Clipboard access is unavailable. Download the PNG and attach it.'; }
  };
  panel.querySelector('[data-download-image]').onclick = () => saveImage(file);
  notice.textContent = canShare ? 'Choose WhatsApp or email in Share if your device offers it.' : 'Download the PNG or copy it, then attach it in WhatsApp or email.';
  panel.showModal();
}
