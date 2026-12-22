const components = (path: string) => path.toLowerCase().split('/').filter(name => name && name !== '.');

export const hasRun = (path: string, run: readonly string[], matches = (part: string, name: string) => part === name) => {
  const parts = components(path);
  return parts.some((_, i) => run.every((name, offset) => parts[i + offset] !== undefined && matches(parts[i + offset], name.toLowerCase())));
};

export const touchesData = (path: string) => hasRun(path, ['backend', 'data']);

export const isEnvFile = (path: string) => {
  const name = components(path).at(-1) ?? '';
  return /^\.env(\..+)?$/.test(name) && name !== '.env.example';
};
