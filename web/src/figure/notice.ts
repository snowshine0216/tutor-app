// Why a save is held back: a crop is still uploading, or an upload failed and needs a retry. Empty = free to save.
export const figureNotice = ({ pending, failed }: { pending: readonly string[]; failed: readonly string[] }): string =>
  failed.length ? '有配图没能保存，请点“重试”，或选择“先不放配图”后再确认。'
    : pending.length ? '配图正在保存，请稍等一下再确认。' : '';

// Settled = staged, explicitly missing, or failed (a retry is offered). Only a proposed or uploading crop is still outstanding.
export const slotSettled = (slot: { status: string } | undefined): boolean => slot?.status !== 'staging' && slot?.status !== 'proposed';

export const slotNotice = (slot: { status: string } | undefined): string =>
  figureNotice({ pending: slot?.status === 'staging' || slot?.status === 'proposed' ? ['slot'] : [], failed: slot?.status === 'failed' ? ['slot'] : [] });
