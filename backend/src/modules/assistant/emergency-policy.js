// Keep the gateway available without FastAPI. The shared regression cases are
// also exercised by Python so the two boundaries agree on incident routing.
function clearCurrentIncident(message) {
  const text = message.normalize('NFC').toLowerCase()
    .replaceAll('học', 'study').replaceAll('bóng', 'ball').replaceAll('phỏng', 'bong')
    .normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd')
    .replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/\bhoc (?=cach|so cuu|kien thuc|ve )/g, 'study ');
  const has = phrases => phrases.some(phrase => ` ${text} `.includes(` ${phrase} `));
  const learning = has(['study', 'on tap', 'gia dinh tinh huong', 'tinh huong gia dinh',
    'kien thuc', 'trong tai lieu', 'ly thuyet', 'neu gap', 'gia su', 'hoc cach', 'cach tiep can',
    'tim hieu', 'giai thich', 'bai hoc', 'vi du']);
  const personal = /\b(toi|minh|ba|me|bo|ban|chau|be|con|em|anh|chi|ong) (?:(?:toi|minh|ay|nha|ben canh) )?(?:dang |vua )?(?:bi|khong tho|khong dap ung|bat tinh|co giat|chay mau|ngung tim|hoc)\b/.test(text)
    || /\bnguoi (?:nha|ben canh|truoc mat|nay|kia) (?:(?:toi|minh) )?(?:dang |vua )?(?:bi|khong tho|khong dap ung|bat tinh|co giat|chay mau|ngung tim|hoc)\b/.test(text);
  const current = has(['ngay bay gio', 'cuu voi', 'cap cuu', 'dang bi', 'vua bi',
    'khong tho duoc', 'khong tho', 'khong dap ung', 'tho ngap', 'tim tai', 'chay mau khong cam', 'chay mau rat nhieu', 'chay mau o at', 'bat tinh']);
  return (personal || current) && (!learning || personal || has(['dang bi', 'vua bi', 'cuu voi']));
}

module.exports = { clearCurrentIncident };
