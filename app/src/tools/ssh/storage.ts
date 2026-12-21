import AsyncStorage from '@react-native-async-storage/async-storage';

export type SshHost = {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  password: string;
  privateKey: string;
  passphrase: string;
  updatedAt: number;
};

const KEY = 'echox:ssh:hosts:v1';

export async function loadSshHosts(): Promise<SshHost[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SshHost[]) : [];
  } catch {
    return [];
  }
}

export async function getSshHost(id: string): Promise<SshHost | null> {
  const list = await loadSshHosts();
  return list.find((item) => item.id === id) || null;
}

export async function saveSshHost(input: Omit<SshHost, 'id' | 'updatedAt'> & { id?: string }): Promise<SshHost[]> {
  const list = await loadSshHosts();
  const now = Date.now();
  if (input.id && list.some((item) => item.id === input.id)) {
    const next = list.map((item) =>
      item.id === input.id
        ? {
            ...item,
            name: input.name,
            host: input.host,
            port: input.port,
            username: input.username,
            password: input.password,
            privateKey: input.privateKey,
            passphrase: input.passphrase,
            updatedAt: now,
          }
        : item,
    );
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
    return next;
  }
  const created: SshHost = {
    ...input,
    id: `ssh_${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    updatedAt: now,
  };
  const next = [...list, created];
  await AsyncStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

export async function deleteSshHost(id: string): Promise<SshHost[]> {
  const list = await loadSshHosts();
  const next = list.filter((item) => item.id !== id);
  await AsyncStorage.setItem(KEY, JSON.stringify(next));
  return next;
}
