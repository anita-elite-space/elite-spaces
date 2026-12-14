'use client';

import { useState, type InputHTMLAttributes } from 'react';

const MAX_SIDE = 1280;
const QUALITY = 0.8;

/** Shrinks one photo to at most 1280 px on its longest side as a JPEG. Returns the original if that is not smaller. */
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const g = canvas.getContext('2d');
    if (!g) return file;
    g.fillStyle = '#ffffff'; // transparent PNG areas become white, not black
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
    return new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
  } catch {
    return file; // the server still checks and cleans every photo
  }
}

/**
 * A photo file input that makes the chosen photos small (1280 px, JPEG) in the browser before the form
 * sends them: faster uploads on mobile data. The form is blocked while photos are being prepared.
 */
export default function PhotoInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'>) {
  const [note, setNote] = useState('');

  return (
    <>
      <input
        {...props}
        type="file"
        onChange={async (e) => {
          const input = e.currentTarget;
          const files = Array.from(input.files ?? []);
          if (files.length === 0 || typeof DataTransfer === 'undefined') return;
          input.setCustomValidity('Please wait, the photos are being prepared.');
          setNote('Preparing photos…');
          const before = files.reduce((n, f) => n + f.size, 0);
          const small = await Promise.all(files.map(shrink));
          const dt = new DataTransfer();
          small.forEach((f) => dt.items.add(f));
          input.files = dt.files;
          input.setCustomValidity('');
          const after = small.reduce((n, f) => n + f.size, 0);
          setNote(after < before ? `Ready: ${mb(before)} made smaller to ${mb(after)}.` : '');
        }}
      />
      {note && <span className="muted" style={{ fontSize: 13 }}>{note}</span>}
    </>
  );
}

const mb = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
