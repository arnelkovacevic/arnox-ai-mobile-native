// Stanje Maca na kojem radi server (za ekran Sistem i motor): procesor, memorija, disk. Čita se samo na zahtjev.
// Sve je jeftino (očitavanje brojača i jedan `df`), pa osvježavanje svakih nekoliko sekundi ne opterećuje server.
import { execFile } from 'node:child_process';
import { cpus as osCpus, freemem, totalmem, uptime as uptimeSeconds } from 'node:os';

export interface CpuTimes {
  idle: number;
  total: number;
}

// Uređaj na kojem radi server (čita se jednom): model, procesor i RAM.
export interface DeviceInfo {
  name: string;
  model: string;
  cpu: string;
  ramGb: number;
}

export interface SystemStats {
  device: DeviceInfo | null;
  cpuPercent: number;
  cpuModelGhz: number | null;
  cores: number;
  ramUsedBytes: number;
  ramTotalBytes: number;
  diskUsedBytes: number;
  diskTotalBytes: number;
  gpu: false;
}

// Zbir vremena po jezgrima: ukupno i neaktivno. Zajedno daju zauzeće između dva očitavanja.
export function cpuTotals(cpus: { times: { user: number; nice: number; sys: number; idle: number; irq: number } }[]): CpuTimes {
  let idle = 0;
  let total = 0;
  for (const c of cpus) {
    const t = c.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.idle + t.irq;
  }
  return { idle, total };
}

// Zauzeće procesora (%) između dva očitavanja.
export function cpuPercent(prev: CpuTimes, next: CpuTimes): number {
  const dt = next.total - prev.total;
  const di = next.idle - prev.idle;
  if (dt <= 0) return 0;
  return Math.round(Math.min(100, Math.max(0, (1 - di / dt) * 100)));
}

// Ime uređaja iz identifikatora modela (npr. MacBookPro15,1 je MacBook Pro 2018).
export function deviceName(modelId: string): string {
  const family: [RegExp, string][] = [
    [/^MacBookPro(\d+)/, 'MacBook Pro'],
    [/^MacBookAir(\d+)/, 'MacBook Air'],
    [/^Macmini(\d+)/, 'Mac mini'],
    [/^iMac(\d+)/, 'iMac'],
    [/^MacPro(\d+)/, 'Mac Pro'],
  ];
  for (const [re, label] of family) {
    const m = re.exec(modelId);
    if (m) return label;
  }
  return modelId || 'Mac';
}

// Godina po generaciji MacBook Pro (Intel): 15,x je 2018 i 2019, 14,x je 2017. Nepoznato se ne prikazuje.
export function deviceYear(modelId: string): number | null {
  const gen = /^MacBookPro(\d+)/.exec(modelId)?.[1];
  const years: Record<string, number> = { '13': 2017, '14': 2017, '15': 2018 };
  return gen && years[gen] ? years[gen] : null;
}

// Opis uređaja za ekran: "MacBook Pro 2018 · MacBookPro15,1".
export function describeDevice(modelId: string, cpuBrand: string, memBytes: number): DeviceInfo {
  const name = deviceName(modelId);
  const year = deviceYear(modelId);
  return {
    name: year ? `${name} ${year}` : name,
    model: modelId,
    cpu: cpuBrand.replace(/\(R\)|\(TM\)/g, '').replace(/\s+CPU.*$/, '').trim(),
    ramGb: Math.round(memBytes / 2 ** 30),
  };
}

// Izlaz `df -k <volumen>`: drugi red je Filesystem, 1024-blocks, Used, Available. Zauzeće je ukupno minus slobodno:
// na macOS-u Used u df-u broji samo sistemski dio, a ne podatke (Finder pokazuje ukupno zauzeće).
export function parseDfKb(stdout: string): { totalBytes: number; usedBytes: number } | null {
  const line = stdout.trim().split('\n')[1];
  if (!line) return null;
  const parts = line.trim().split(/\s+/);
  const total = Number(parts[1]);
  const available = Number(parts[3]);
  if (!Number.isFinite(total) || !Number.isFinite(available) || total <= 0) return null;
  return { totalBytes: total * 1024, usedBytes: Math.max(0, total - available) * 1024 };
}

// Izlaz `vm_stat`: zauzeta memorija kao u Activity Monitoru = aktivna + wired + kompresovana.
// Veličina stranice je u zaglavlju. Node-ov freemem ovo ne računa (neaktivna i keš se broje kao zauzeti).
export function parseVmStat(stdout: string): number | null {
  const pageMatch = /page size of (\d+) bytes/.exec(stdout);
  if (!pageMatch) return null;
  const pageSize = Number(pageMatch[1]);
  const pages = (label: string): number => {
    const m = new RegExp(`${label}:\\s+(\\d+)\\.`).exec(stdout);
    return m ? Number(m[1]) : 0;
  };
  const used = pages('Pages active') + pages('Pages wired down') + pages('Pages occupied by compressor');
  return used > 0 ? used * pageSize : null;
}

type Exec = (file: string, args: string[]) => Promise<string>;

const execCmd: Exec = (file, args) =>
  new Promise((resolve, reject) => {
    execFile(file, args, { timeout: 3000, maxBuffer: 64 * 1024, windowsHide: true }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout);
    });
  });

export interface Sampler {
  sample(): Promise<SystemStats>;
  details(): Promise<{ osVersion: string | null; uptimeSeconds: number; cores: number; cpuGhz: number | null }>;
}

// Jedan uzorak pri svakom pozivu; CPU se računa u odnosu na prethodni poziv (ili na pokretanje servera).
// Uređaj se čita jednom (model i procesor se ne mijenjaju). Greška znači null, pa se pokuša ponovo sljedeći put.
async function readDevice(exec: Exec): Promise<DeviceInfo | null> {
  try {
    const out = await exec('sysctl', ['-n', 'hw.model', 'machdep.cpu.brand_string', 'hw.memsize']);
    const [model, cpu, mem] = out.trim().split('\n');
    if (!model || !cpu || !mem) return null;
    return describeDevice(model.trim(), cpu.trim(), Number(mem.trim()));
  } catch {
    return null;
  }
}

export function createSystemSampler(opts: { exec?: Exec; cpus?: () => ReturnType<typeof osCpus>; totalMem?: () => number; freeMem?: () => number } = {}): Sampler {
  const exec = opts.exec ?? execCmd;
  const readCpus = opts.cpus ?? osCpus;
  let prev = cpuTotals(readCpus());
  let device: DeviceInfo | null | undefined;
  // Verzija macOS-a se ne mijenja dok server radi: čita se jednom.
  let osVersion: string | null | undefined;
  return {
    async details() {
      if (osVersion === undefined) {
        try {
          osVersion = (await exec('sw_vers', ['-productVersion'])).trim() || null;
        } catch {
          osVersion = null;
        }
      }
      const cpuList = readCpus();
      return {
        osVersion,
        uptimeSeconds: Math.round(uptimeSeconds()),
        cores: cpuList.length,
        cpuGhz: cpuList[0] ? Math.round((cpuList[0].speed / 1000) * 100) / 100 : null,
      };
    },
    async sample() {
      if (device === undefined || device === null) device = await readDevice(exec);
      const now = cpuTotals(readCpus());
      const percent = cpuPercent(prev, now);
      prev = now;
      const cpuList = readCpus();
      const ramTotal = (opts.totalMem ?? totalmem)();
      let ramUsed = ramTotal - (opts.freeMem ?? freemem)();
      try {
        ramUsed = parseVmStat(await exec('vm_stat', [])) ?? ramUsed;
      } catch {
        // Bez vm_stat-a ostaje procjena iz Node-a.
      }
      let disk = { totalBytes: 0, usedBytes: 0 };
      try {
        disk = parseDfKb(await exec('df', ['-k', '/System/Volumes/Data'])) ?? disk;
      } catch {
        // Bez diska u odgovoru: prikazuje se nula, ostalo radi.
      }
      return {
        device,
        cpuPercent: percent,
        cpuModelGhz: cpuList[0] ? Math.round((cpuList[0].speed / 1000) * 100) / 100 : null,
        cores: cpuList.length,
        ramUsedBytes: ramUsed,
        ramTotalBytes: ramTotal,
        diskUsedBytes: disk.usedBytes,
        diskTotalBytes: disk.totalBytes,
        gpu: false,
      };
    },
  };
}
