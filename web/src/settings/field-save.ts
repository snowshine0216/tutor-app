export type FieldSave<T> = { confirmed: T; pending?: T; unconfirmed: boolean };

export const startField = <T,>(confirmed: T): FieldSave<T> => ({ confirmed, unconfirmed: false });

export const startSave = <T,>(state: FieldSave<T>, value: T): FieldSave<T> => ({ ...state, pending: value });

export const failSave = <T,>(state: FieldSave<T>, sent: T): FieldSave<T> =>
  (state.pending === sent ? { confirmed: state.confirmed, unconfirmed: true } : state);

export const confirmSave = <T,>(state: FieldSave<T>, sent: T, confirmed: T): FieldSave<T> =>
  (state.pending === sent ? { confirmed, unconfirmed: false } : { ...state, confirmed });

export const blurSends = <T,>(state: FieldSave<T>, next: T): boolean =>
  state.unconfirmed || (state.pending !== undefined && state.pending !== next) || next !== state.confirmed;
