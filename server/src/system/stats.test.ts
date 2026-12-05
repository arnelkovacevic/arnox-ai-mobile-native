// Stanje Maca: parsiranje df izlaza, zauzeće procesora između uzoraka i odgovor bez diska.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSystemSampler, cpuPercent, cpuTotals, deviceName, deviceYear, describeDevice, parseDfKb, parseVmStat } from './stats.js';

test('df izlaz se pretvara u bajtove', () => {
  const out = 'Filesystem 1024-blocks Used Available Capacity iused ifree %iused Mounted on\n/dev/disk1s5 488245288 419340000 68905288 86% 1 2 0% /\n';
  // Zauzeće = ukupno minus slobodno (68905288 je slobodno, ne ono što je u koloni Used)
  assert.deepEqual(parseDfKb(out), { totalBytes: 488245288 * 1024, usedBytes: (488245288 - 68905288) * 1024 });
  assert.equal(parseDfKb(''), null);
});

test('vm_stat: zauzeto je aktivna + wired + kompresovana, u bajtovima stranice', () => {
  const out = 'Mach Virtual Memory Statistics: (page size of 4096 bytes)\nPages free: 492958.\nPages active: 1000.\nPages wired down: 500.\nPages occupied by compressor: 100.\nPages inactive: 9999.\n';
  assert.equal(parseVmStat(out), (1000 + 500 + 100) * 4096);
  assert.equal(parseVmStat('nema zaglavlja'), null);
});

test('zauzeće procesora je udio zauzetog vremena između dva očitavanja', () => {
  const a = cpuTotals([{ times: { user: 100, nice: 0, sys: 100, idle: 800, irq: 0 } }]);
  const b = cpuTotals([{ times: { user: 200, nice: 0, sys: 150, idle: 850, irq: 0 } }]);
  // ukupno +200, neaktivno +50: zauzeto 75%
  assert.equal(cpuPercent(a, b), 75);
  assert.equal(cpuPercent(a, a), 0);
});

test('uzorak vraća memoriju, procesor i disk; bez diska su nule', async () => {
  const cpus = () => [{ speed: 2600, times: { user: 10, nice: 0, sys: 10, idle: 80, irq: 0 } }];
  const ok = createSystemSampler({
    exec: async () => 'Filesystem 1024-blocks Used Available Capacity iused ifree %iused Mounted on\n/dev/x 1000 400 600 40% 1 1 0% /\n',
    cpus,
    totalMem: () => 16_000,
    freeMem: () => 4_000,
  });
  const s = await ok.sample();
  assert.equal(s.ramUsedBytes, 12_000);
  assert.equal(s.ramTotalBytes, 16_000);
  assert.equal(s.diskUsedBytes, 400 * 1024);
  assert.equal(s.gpu, false);
  assert.equal(s.cores, 1);

  const broken = createSystemSampler({
    exec: async () => {
      throw new Error('nema df');
    },
    cpus,
    totalMem: () => 16_000,
    freeMem: () => 4_000,
  });
  const b = await broken.sample();
  assert.equal(b.diskTotalBytes, 0);
  assert.equal(b.ramUsedBytes, 12_000);
});

test('uređaj: MacBook Pro 2018 iz identifikatora, procesor bez suvišnih dijelova, RAM u GB', () => {
  assert.equal(deviceName('MacBookPro15,1'), 'MacBook Pro');
  assert.equal(deviceYear('MacBookPro15,1'), 2018);
  assert.equal(deviceYear('Macmini8,1'), null);
  assert.deepEqual(describeDevice('MacBookPro15,1', 'Intel(R) Core(TM) i7-8850H CPU @ 2.60GHz', 17179869184), {
    name: 'MacBook Pro 2018',
    model: 'MacBookPro15,1',
    cpu: 'Intel Core i7-8850H',
    ramGb: 16,
  });
});

test('uređaj se čita iz sysctl izlaza i ide uz stanje', async () => {
  const exec = async (file: string) => {
    if (file === 'sysctl') return 'MacBookPro15,1\nIntel(R) Core(TM) i7-8850H CPU @ 2.60GHz\n17179869184\n';
    if (file === 'vm_stat') return 'Mach Virtual Memory Statistics: (page size of 4096 bytes)\nPages active: 1000.\n';
    return 'Filesystem 1024-blocks Used Available Capacity iused ifree %iused Mounted on\n/dev/x 1000 400 600 40% 1 1 0% /\n';
  };
  const s = await createSystemSampler({ exec, cpus: () => [{ speed: 2600, times: { user: 1, nice: 0, sys: 1, idle: 8, irq: 0 } }] as never, totalMem: () => 1, freeMem: () => 0 }).sample();
  assert.equal(s.device?.name, 'MacBook Pro 2018');
  assert.equal(s.device?.ramGb, 16);
});
