// API client for custom HTML tabs metadata and JSON-encoded file content.
import { call } from './api';

export type HtmlTabMeta = { id: string; name: string; filename: string };

const BASE = '/api/html-tabs';
const JSON_HEADERS = { 'content-type': 'application/json' };
const tabUrl = (id: string) => `${BASE}/${encodeURIComponent(id)}`;

export const listHtmlTabs = () => call<HtmlTabMeta[]>(BASE);

export const getHtmlTabHtml = (id: string) => call<{ html: string }>(tabUrl(id));

export const createHtmlTab = (body: { name: string; filename: string; html: string }) =>
  call<HtmlTabMeta[]>(BASE, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body) });

export const replaceHtmlTab = (id: string, body: { filename: string; html: string }) =>
  call<HtmlTabMeta[]>(tabUrl(id), { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify(body) });

export const deleteHtmlTab = (id: string) =>
  call<HtmlTabMeta[]>(tabUrl(id), { method: 'DELETE' });
