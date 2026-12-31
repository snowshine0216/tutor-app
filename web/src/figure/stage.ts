// The I/O edge of figure.attach: crop the uploaded pixels, stage the crop, return the server-issued ref.
import { type FigureRegion, type Orientation } from '@tutor/shared';
import { stageFigure } from '../api';
import { cropRegion, wholePhotoCrop, type Crop, type Photo } from '../photo';

export type Staged = { ref: string; preview: string };
type Target = { scope: string; occ: number }; // the occurrence id the server recorded for the item (T107 review #3)

const send = async (t: Target, crop: Crop): Promise<Staged> =>
  ({ ref: (await stageFigure({ ...t, mime: crop.mime, image: crop.base64 })).ref, preview: crop.dataUrl });

export const stageRegion = async (photo: Photo, t: Target, region: FigureRegion, orientation?: Orientation): Promise<Staged> =>
  send(t, await cropRegion(photo, region, orientation));

export const stageUpload = async (file: File, t: Target): Promise<Staged> => send(t, await wholePhotoCrop(file));
