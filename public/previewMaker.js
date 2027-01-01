// TabOS Interactive Bookmark Preview Maker
// Step 1: Minimal top bar lets user scroll/interact with the page freely before capturing.
// Step 2: Captures visible tab and opens full-screen square cropper, broadcasting set_bookmark_preview.
(function () {
  if (document.getElementById('tabos-preview-root')) return;

  const isZh = (navigator.language || '').toLowerCase().startsWith('zh');
  const txt = isZh
    ? { create: '截取预览图', set: '设为预览', cancel: '取消' }
    : { create: 'Create preview', set: 'Set preview', cancel: 'Cancel' };

  const root = document.createElement('div');
  root.id = 'tabos-preview-root';
  root.style.cssText =
    'position:fixed;top:0;left:0;right:0;z-index:2147483647;display:flex;justify-content:center;pointer-events:none;font-family:Poppins,-apple-system,sans-serif;';

  const bar = document.createElement('div');
  bar.style.cssText =
    'margin-top:16px;pointer-events:auto;display:flex;align-items:center;gap:10px;padding:10px 16px;border-radius:14px;background:#ffffff;box-shadow:0 12px 36px rgba(0,0,0,0.22);';

  const createBtn = document.createElement('button');
  createBtn.textContent = txt.create;
  createBtn.style.cssText =
    'border:0;border-radius:10px;padding:8px 18px;font-size:13px;font-weight:600;cursor:pointer;background:#6946ff;color:#ffffff;';

  const cancelTopBtn = document.createElement('button');
  cancelTopBtn.textContent = txt.cancel;
  cancelTopBtn.style.cssText =
    'border:0;border-radius:10px;padding:8px 14px;font-size:13px;font-weight:500;cursor:pointer;background:#e9ecf7;color:#555b70;';

  bar.appendChild(createBtn);
  bar.appendChild(cancelTopBtn);
  root.appendChild(bar);
  document.documentElement.appendChild(root);

  function closePreviewTab() {
    window.removeEventListener('keydown', onKeyDown);
    root.remove();
    chrome.runtime.sendMessage({ action: 'close_bookmark_preview_tab' });
  }

  cancelTopBtn.addEventListener('click', closePreviewTab);

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      closePreviewTab();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  createBtn.addEventListener('click', () => {
    root.style.display = 'none';
    setTimeout(() => {
      chrome.runtime.sendMessage({ action: 'make_screenshot' }, (dataUrl) => {
        if (chrome.runtime.lastError || !dataUrl) {
          root.style.display = 'flex';
          return;
        }
        openCropEditor(dataUrl);
      });
    }, 100);
  });

  function openCropEditor(dataUrl) {
    root.replaceChildren();
    root.style.cssText =
      'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,0.88);display:flex;flex-direction:column;align-items:center;justify-content:center;user-select:none;font-family:Poppins,-apple-system,sans-serif;';

    const stage = document.createElement('div');
    stage.style.cssText =
      'position:relative;max-width:86vw;max-height:76vh;display:inline-block;';

    const img = document.createElement('img');
    img.draggable = false;
    img.style.cssText =
      'display:block;max-width:86vw;max-height:76vh;object-fit:contain;border-radius:8px;';
    stage.appendChild(img);

    const box = document.createElement('div');
    box.style.cssText =
      'position:absolute;border:2px solid #6946ff;box-shadow:0 0 0 9999px rgba(0,0,0,0.55);cursor:move;box-sizing:border-box;';

    const handle = document.createElement('div');
    handle.style.cssText =
      'position:absolute;right:-8px;bottom:-8px;width:16px;height:16px;border-radius:50%;background:#6946ff;border:2px solid #fff;cursor:nwse-resize;';
    box.appendChild(handle);
    stage.appendChild(box);
    root.appendChild(stage);

    const footer = document.createElement('div');
    footer.style.cssText =
      'margin-top:20px;display:flex;align-items:center;gap:12px;';

    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = txt.cancel;
    cancelBtn.style.cssText =
      'border:0;border-radius:10px;padding:10px 20px;font-size:13px;font-weight:500;cursor:pointer;background:#e9ecf7;color:#555b70;';

    const setBtn = document.createElement('button');
    setBtn.textContent = txt.set;
    setBtn.style.cssText =
      'border:0;border-radius:10px;padding:10px 24px;font-size:13px;font-weight:600;cursor:pointer;background:#6946ff;color:#ffffff;';

    footer.appendChild(cancelBtn);
    footer.appendChild(setBtn);
    root.appendChild(footer);

    let bx = 0;
    let by = 0;
    let bSize = 200;

    function syncBox() {
      box.style.left = bx + 'px';
      box.style.top = by + 'px';
      box.style.width = bSize + 'px';
      box.style.height = bSize + 'px';
    }

    img.onload = () => {
      const r = img.getBoundingClientRect();
      bSize = Math.round(Math.min(r.width, r.height) * 0.65);
      bx = Math.round((r.width - bSize) / 2);
      by = Math.round((r.height - bSize) / 2);
      syncBox();
    };
    img.src = dataUrl;

    let mode = null;
    let startX = 0;
    let startY = 0;
    let origX = 0;
    let origY = 0;
    let origS = 0;

    box.addEventListener('mousedown', (e) => {
      if (e.target === handle) return;
      mode = 'move';
      startX = e.clientX;
      startY = e.clientY;
      origX = bx;
      origY = by;
      e.preventDefault();
    });

    handle.addEventListener('mousedown', (e) => {
      mode = 'resize';
      startX = e.clientX;
      startY = e.clientY;
      origS = bSize;
      e.preventDefault();
      e.stopPropagation();
    });

    const onMove = (e) => {
      if (!mode) return;
      const r = img.getBoundingClientRect();
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (mode === 'move') {
        bx = Math.max(0, Math.min(r.width - bSize, origX + dx));
        by = Math.max(0, Math.min(r.height - bSize, origY + dy));
      } else {
        const delta = Math.max(dx, dy);
        const maxS = Math.min(r.width - bx, r.height - by);
        bSize = Math.max(60, Math.min(maxS, origS + delta));
      }
      syncBox();
    };

    const onUp = () => {
      mode = null;
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);

    cancelBtn.addEventListener('click', () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('keydown', onKeyDown);
      closePreviewTab();
    });

    setBtn.addEventListener('click', () => {
      const r = img.getBoundingClientRect();
      const scaleX = img.naturalWidth / r.width;
      const scaleY = img.naturalHeight / r.height;
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(
        img,
        Math.round(bx * scaleX),
        Math.round(by * scaleY),
        Math.round(bSize * scaleX),
        Math.round(bSize * scaleY),
        0,
        0,
        256,
        256
      );
      const cropped = canvas.toDataURL('image/png');
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('keydown', onKeyDown);
      root.remove();
      chrome.runtime.sendMessage({ action: 'set_bookmark_preview', img: cropped });
      chrome.runtime.sendMessage({ action: 'close_bookmark_preview_tab' });
    });
  }
})();
