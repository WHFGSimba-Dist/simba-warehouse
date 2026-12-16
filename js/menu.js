// Menu per peran mengikuti izin dari server (boot.perms). Menu yang belum dibangun ditandai "Segera".
// Warna kelompok (ikon geometris berwarna di sidebar): ungu ringkasan, oranye outbound, biru inbound, ungu-merah pasca-release, hijau data & sistem
export const TONE = { null: 'purple', Outbound: 'orange', 'Tugas Saya': 'orange', Inbound: 'blue', 'Pasca-Release': 'red', 'Data & Sistem': 'green' };
export const MENU = [
  { group: null, items: [{ id: 'dashboard', label: 'Dashboard', icon: 'dashboard', route: '/dashboard', perm: 'dashboard.view' }] },
  {
    group: 'Outbound', items: [
      { id: 'planning', label: 'Delivery Planning', icon: 'plan', route: '/planning', perm: ['plan.view', 'plan.write'] },
      { id: 'monitoring', label: 'Delivery Monitoring', icon: 'monitor', route: '/monitoring', perm: 'delivery.view' },
      { id: 'registrasi', label: 'Kotak Masuk Registrasi', icon: 'inbox', route: '/registrasi', perm: 'intake.manage' },
      { id: 'tugas-checker', label: 'Tugas Checker', icon: 'checker', route: '/tugas-checker', perm: 'checker.assign' },
      { id: 'loading', label: 'Loading Management', icon: 'door', route: '/loading', perm: 'loading.viewSummary' },
      { id: 'loading-complete', label: 'Loading Complete', icon: 'done', route: '/loading-complete', perm: 'loading.viewSummary' },
      { id: 'spb', label: 'SPB / Nomor Pengiriman', icon: 'spb', route: '/spb', perm: ['spb.write', 'spb.view'] },
      { id: 'release', label: 'Truck Release', icon: 'release', route: '/release', perm: 'release.do' }
    ]
  },
  {
    group: 'Tugas Saya', items: [
      { id: 'c-tugas', label: 'Tugas', icon: 'checker', route: '/c/tugas', perm: 'checker.selfTake' },
      { id: 'c-antrean', label: 'Antrean', icon: 'clipboard', route: '/c/antrean', perm: 'checker.selfTake' },
      { id: 'c-handover', label: 'Handover', icon: 'refresh', route: '/c/handover', perm: 'handover.use' }
    ]
  },
  {
    group: 'Inbound', items: [
      { id: 'receiving', label: 'Receiving', icon: 'receive', route: '/receiving/baru', perm: 'receiving.write' },
      { id: 'receiving-list', label: 'Riwayat Receiving', icon: 'history', route: '/receiving', perm: ['receiving.view', 'receiving.write'] },
      { id: 'putaway', label: 'Putaway', icon: 'putaway', route: '/putaway', perm: ['putaway.write', 'receiving.view'] }
    ]
  },
  {
    group: 'Pasca-Release', items: [
      { id: 'inapan', label: 'Inapan / Bongkaran', icon: 'inapan', route: '/inapan', perm: ['inapan.view'], notRole: ['EXPEDITION'] },
      { id: 'container', label: 'Container Monitoring', icon: 'ship', route: '/inapan/container', perm: ['container.view'], notRole: ['EXPEDITION'] },
      { id: 'p-kendaraan', label: 'Kendaraan', icon: 'truck', route: '/p/kendaraan', role: ['EXPEDITION'] },
      { id: 'p-kontainer', label: 'Kontainer', icon: 'ship', route: '/p/kontainer', role: ['EXPEDITION'] }
    ]
  },
  {
    group: 'Data & Sistem', items: [
      { id: 'master', label: 'Master Data', icon: 'database', route: '/master', perm: ['master.view', 'master.write', 'tariff.view'] },
      { id: 'pengajuan', label: 'Pengajuan Perubahan', icon: 'clipboard', route: '/master/pengajuan', perm: ['master.propose', 'master.approve'] },
      { id: 'impor', label: 'Impor Excel', icon: 'upload', route: '/master/impor', perm: 'master.import' },
      { id: 'reports', label: 'Reports', icon: 'chart', route: '/reports', perm: 'report.export' },
      { id: 'audit', label: 'Audit Log', icon: 'audit', route: '/audit', perm: 'audit.view' },
      { id: 'users', label: 'User Management', icon: 'users', route: '/users', perm: 'user.manage' },
      { id: 'akun-ekspedisi', label: 'Akun Ekspedisi', icon: 'truck', route: '/akun-ekspedisi', perm: 'expAccount.manage', notRole: ['ADMIN'] },
      { id: 'status-sistem', label: 'Status Sistem', icon: 'power', route: '/status-sistem', perm: 'system.admin' },
      { id: 'settings', label: 'System Settings', icon: 'settings', route: '/settings', perm: ['settings.write', 'settings.view'] }
    ]
  }
];

// Navigasi bawah HP: 4 menu tersering per peran (§25.7.5)
export const BOTTOM = {
  ADMIN: ['dashboard', 'monitoring', 'loading', 'more'],
  WAREHOUSE_ADMIN: ['dashboard', 'monitoring', 'loading', 'more'],
  SUPERVISOR: ['dashboard', 'monitoring', 'release', 'more'],
  MANAGER: ['dashboard', 'monitoring', 'reports', 'more'],
  CHECKER: ['c-tugas', 'c-antrean', 'c-handover', 'akun'],
  OPERATOR_STFG: ['receiving', 'receiving-list', 'putaway', 'akun'],
  EXPEDITION: ['p-kendaraan', 'p-kontainer', 'akun', null]
};

export const HOME = { CHECKER: '/c/tugas', OPERATOR_STFG: '/receiving/baru', EXPEDITION: '/p/kendaraan' };

export function visibleMenu(boot) {
  const role = boot.user.role;
  const perms = new Set(boot.perms);
  const ok = (it) => {
    if (it.role && !it.role.includes(role)) return false;
    if (it.notRole && it.notRole.includes(role)) return false;
    if (!it.perm) return !!it.role;
    return [].concat(it.perm).some((p) => perms.has(p));
  };
  return MENU.map((g) => ({ group: g.group, items: g.items.filter(ok) })).filter((g) => g.items.length);
}

export function findItem(id) {
  for (const g of MENU) for (const it of g.items) if (it.id === id) return it;
  return null;
}
