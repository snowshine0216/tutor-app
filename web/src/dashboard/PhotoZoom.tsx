// Shared thumbnail + accessible zoom dialog (Escape, 关闭, backdrop click) for FigureCell and PhotoCell.
import { useRef, useState } from 'react';

type ZoomProps = {
  url: string;
  alt: string;
  zoomLabel: string;
  closeLabel: string;
  thumbClass: string;
  dialogClass: string;
  allowFullSize?: boolean;
  onError: () => void;
  onLoad?: () => void;
};

type ContentProps = {
  url: string;
  alt: string;
  closeLabel: string;
  allowFullSize?: boolean;
  full: boolean;
  toggle: () => void;
  close: () => void;
};

const ZoomContent = ({ url, alt, closeLabel, allowFullSize, full, toggle, close }: ContentProps) => {
  if (!allowFullSize) {
    return <>
      <img src={url} alt={alt} />
      <button type="button" className="btn sm" autoFocus onClick={close}>{closeLabel}</button>
    </>;
  }
  // Lazy: a closed dialog is not displayed, so the full photo is fetched only when it opens.
  return <>
    <div className={full ? 'photo-zoom-body full' : 'photo-zoom-body'}><img src={url} alt={alt} loading="lazy" /></div>
    <div className="photo-zoom-actions">
      <button type="button" className="btn sm" onClick={toggle}>{full ? '缩小' : '放大'}</button>
      <button type="button" className="btn sm" autoFocus onClick={close}>{closeLabel}</button>
    </div>
  </>;
};

export const PhotoZoom = ({ url, alt, zoomLabel, closeLabel, thumbClass, dialogClass, allowFullSize, onError, onLoad }: ZoomProps) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const [full, setFull] = useState(false);
  const close = () => dialog.current?.close();
  return <>
    <button type="button" className={thumbClass} aria-label={zoomLabel} onClick={() => dialog.current?.showModal()}>
      <img src={url} alt={alt} loading="lazy" onError={onError} onLoad={onLoad} />
    </button>
    <dialog ref={dialog} className={dialogClass} aria-label={alt} onClose={() => setFull(false)} onClick={(e) => { if (e.target === dialog.current) close(); }}>
      <ZoomContent url={url} alt={alt} closeLabel={closeLabel} allowFullSize={allowFullSize} full={full} toggle={() => setFull((v) => !v)} close={close} />
    </dialog>
  </>;
};
