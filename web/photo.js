export function setupPhoto(androidTools) {
  const $ = (id) => document.getElementById(id);
  const dialog = $('photo-dialog');
  const video = $('photo-video');
  const preview = $('photo-preview');
  const capture = $('capture-photo');
  const share = $('share-photo');
  const retake = $('retake-photo');
  const status = $('photo-status');
  let session;

  function stopCamera() {
    session?.stream?.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
  }

  function clear() {
    stopCamera();
    if (session?.previewUrl) URL.revokeObjectURL(session.previewUrl);
    session = null;
    preview.removeAttribute('src');
    preview.hidden = true;
  }

  async function startCamera() {
    clear();
    const current = {};
    session = current;
    video.hidden = false;
    capture.hidden = false;
    capture.disabled = true;
    retake.hidden = true;
    share.hidden = true;
    status.textContent = 'Membuka kamera…';
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Kamera memerlukan pelayar yang menyokongnya.');
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      if (session !== current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      current.stream = stream;
      video.srcObject = stream;
      await video.play();
      if (session !== current) return;
      capture.disabled = false;
      status.textContent = '';
    } catch (error) {
      if (session !== current) return;
      stopCamera();
      capture.hidden = true;
      retake.hidden = false;
      status.textContent = error.name === 'NotAllowedError' ? 'Benarkan akses kamera dan cuba lagi.'
        : error.name === 'NotFoundError' ? 'Kamera tidak dikesan.' : error.message;
    }
  }

  capture.onclick = () => {
    if (!session || !video.videoWidth || !video.videoHeight) return;
    const current = session;
    capture.disabled = true;
    const scale = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (session !== current) return;
      if (!blob) {
        capture.disabled = false;
        status.textContent = 'Gambar tidak dapat disimpan. Cuba lagi.';
        return;
      }
      stopCamera();
      current.file = new File([blob], 'Waktu-Solat.jpg', { type: 'image/jpeg' });
      current.previewUrl = URL.createObjectURL(blob);
      preview.src = current.previewUrl;
      preview.hidden = false;
      video.hidden = true;
      capture.hidden = true;
      retake.hidden = false;
      share.hidden = false;
      share.textContent = androidTools || navigator.canShare?.({ files: [current.file] }) ? 'Kongsi ke Instagram' : 'Muat turun gambar';
      status.textContent = '';
    }, 'image/jpeg', 0.9);
  };

  share.onclick = async () => {
    const current = session;
    if (!current?.file) return;
    try {
      if (androidTools) {
        const jpeg = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.onerror = reject;
          reader.readAsDataURL(current.file);
        });
        if (session !== current) return;
        if (!androidTools.sharePhoto(jpeg)) throw new Error('Gambar tidak dapat dikongsi.');
      } else if (navigator.canShare?.({ files: [current.file] })) {
        await navigator.share({ files: [current.file] });
      } else {
        const download = document.createElement('a');
        download.href = current.previewUrl;
        download.download = current.file.name;
        download.click();
      }
    } catch (error) {
      if (session === current && error.name !== 'AbortError') status.textContent = 'Perkongsian gagal. Cuba lagi.';
    }
  };

  $('open-photo').onclick = () => { dialog.showModal(); void startCamera(); };
  $('close-photo').onclick = () => dialog.close();
  retake.onclick = () => { void startCamera(); };
  dialog.addEventListener('close', clear);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && dialog.open && !session?.file) dialog.close();
  });
}
