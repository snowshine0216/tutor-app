// Two ways to give a worksheet photo: the camera, or the photo library.
// iPad Safari's camera (capture="environment") cannot switch to the library, so each has its own input.
import type { ChangeEvent } from 'react';

type Props = { onFile: (f?: File) => void; camera: string; library: string; disabled?: boolean; primary?: boolean };

export const PhotoPick = ({ onFile, camera, library, disabled, primary = true }: Props) => {
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    onFile(e.target.files?.[0]);
    e.target.value = ''; // the same photo can be picked again
  };
  return (
    <>
      <label className={primary ? 'btn pri' : 'btn'}>📷 {camera}
        <input className="sr" type="file" accept="image/*" capture="environment" onChange={pick} disabled={disabled} />
      </label>
      <label className="btn">🖼️ {library}
        <input className="sr" type="file" accept="image/*" onChange={pick} disabled={disabled} />
      </label>
    </>
  );
};
