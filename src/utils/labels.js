// Turn stored codes into words in the current language.
export function makeLabels(t) {
  return {
    inv: (v) => ({ under_process: t('underProcess'), completed: t('completed') }[v] || ''),
    arrest: (v) => ({ arrested: t('arrestedShort'), not_arrested: t('notArrestedShort') }[v] || ''),
    remand: (v, kind) => (v === 'taken' ? t(kind === 'police' ? 'policeRemandTaken' : 'judicialRemandTaken')
      : v === 'not_taken' ? t(kind === 'police' ? 'policeRemandNotTaken' : 'judicialRemandNotTaken') : ''),
    cat173: (v) => ({ khana2: t('khana2'), khana3: t('khana3'), ikhraj: t('ikhraj') }[v] || ''),
    road: (v) => ({ pending: t('roadPending'), wapis: t('roadWapisShort') }[v] || ''),
    done: (v) => (v ? t('done') : t('pending')),
    yesNo: (v) => (v ? t('yes') : t('no')),
  };
}
