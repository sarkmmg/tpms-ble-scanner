/**
 * რელიზის აღწერის (Changelog) პარსერი TPMS BLE სკანერის OTA განახლებებისთვის.
 * უზრუნველყოფს ქართული ტექსტის ვალიდაციას, უსაფრთხო ჩანაცვლებას
 * (URL-ების, დომენების, რეპოს სახელებისა და ფაილის გზების დაუზიანებლად)
 * და სუფთა ქართულ fallback ტექსტს.
 */

/** ამოწმებს შეიცავს თუ არა ტექსტი ქართულ ასოებს (ასომთავრული, მხედრული, მთავრული) */
export const HAS_GEORGIAN_REGEX = /[Ⴀ-ჿ]/;

/** ნაგულისხმევი ქართული ტექსტი, როცა რელიზში ქართული აღწერა არ მოიძებნა */
export const DEFAULT_GEORGIAN_CHANGELOG =
  'აპლიკაციის გაუმჯობესება და ხარვეზების გასწორება';

interface SafeReplacementRule {
  /** ზუსტი ფრაზა, რომელიც უნდა შეიცვალოს მხოლოდ იზოლირებულ ტექსტში */
  pattern: RegExp;
  /** ქართული ჩანაცვლება */
  replacement: string;
}

/**
 * უსაფრთხო საზღვრები (lookbehind / lookahead):
 * ჩანაცვლება არასდროს შეეხება ტექსტს, რომლის წინ ან შემდეგ არის
 * ლათინური/ქართული ასო, ციფრი ან URL/დომენის/რეპოს/ფაილის სიმბოლოები
 * (/, ., :, -, _, @, \, ?, &, #, =).
 */
const SAFE_PREFIX = '(?<![A-Za-z0-9\\u10A0-\\u10FF_./@\\\\?&#=-])(?<!:\\/\\/)';
const SAFE_SUFFIX = '(?![A-Za-z0-9\\u10A0-\\u10FF_./@\\\\?&#=-])(?!:\\/)';

function buildProtectedRegex(phrasePattern: string): RegExp {
  return new RegExp(`${SAFE_PREFIX}(?:${phrasePattern})${SAFE_SUFFIX}`, 'gi');
}

/** ბრენდისა და ძირითადი ტერმინების უსაფრთხო ჩანაცვლების წესები */
const SAFE_BRAND_REPLACEMENTS: SafeReplacementRule[] = [
  {
    pattern: buildProtectedRegex('TPMS\\s+BLE\\s+Scanner|TPMS\\s+Scanner'),
    replacement: 'TPMS BLE სკანერი',
  },
  {
    pattern: buildProtectedRegex('TpmsBleScanner|TpmsScanner'),
    replacement: 'TPMS BLE სკანერი',
  },
  {
    pattern: buildProtectedRegex('OTA\\s+Update'),
    replacement: 'OTA განახლება',
  },
  {
    pattern: buildProtectedRegex('Bug\\s+Fixes?'),
    replacement: 'ხარვეზების გასწორება',
  },
];

/**
 * დროებით იცავს URL-ებს, ფაილის გზებს, რეპოს სახელებს (owner/repo),
 * დომენებსა და inline კოდის ბლოკებს, რათა ჩანაცვლებამ ისინი ვერ შეცვალოს.
 */
const PROTECTED_TOKEN_REGEX =
  /(`[^`]+`|https?:\/\/[^\s)\]]+|(?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+|\b[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+){1,}\b)/g;

/**
 * ატარებს უსაფრთხო ტექსტურ ჩანაცვლებას ისე, რომ URL-ები, დომენები,
 * რეპოს სახელები და ფაილის გზები უცვლელი დარჩეს.
 */
export function applySafeBrandReplacements(text: string): string {
  const protectedTokens: string[] = [];

  const masked = text.replace(PROTECTED_TOKEN_REGEX, (match) => {
    const index = protectedTokens.push(match) - 1;
    return `\uE000${index}\uE001`;
  });

  let transformed = masked;
  for (const rule of SAFE_BRAND_REPLACEMENTS) {
    transformed = transformed.replace(rule.pattern, rule.replacement);
  }

  return transformed.replace(/\uE000(\d+)\uE001/g, (_, idx) => {
    return protectedTokens[Number(idx)] ?? '';
  });
}

/**
 * ასუფთავებს Markdown ფორმატირებას (სათაურის #, სიის სიმბოლოები, ზედმეტი ცარიელი ხაზები)
 * და ტოვებს ადამიანისთვის წასაკითხ სტრიქონებს.
 */
function normalizeMarkdownLines(rawText: string): string[] {
  return rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    // ამოვშალოთ ავტომატური GitHub "Full Changelog: https://..." სტრიქონები
    .filter((line) => !/^(\*{0,2})full\s+changelog\*{0,2}\s*:/i.test(line))
    .map((line) =>
      line
        .replace(/^#{1,6}\s+/, '')
        .replace(/^[-*•]\s+/, '')
        .replace(/^\d+\.\s+/, '')
        .trim()
    )
    .filter((line) => line.length > 0);
}

/**
 * ამუშავებს GitHub რელიზის ან commit-ის ტექსტს და აბრუნებს სუფთა ქართულ აღწერას.
 * 1) ჯერ ამოწმებს HAS_GEORGIAN_REGEX-ს (`/[Ⴀ-ჿ]/`).
 * 2) თუ ქართული ასოები არ არის, აბრუნებს სტანდარტულ ქართულ fallback ტექსტს.
 * 3) თუ ქართული ტექსტი არსებობს, ასრულებს უსაფრთხო ჩანაცვლებას URL/დომენი/რეპო/გზის დაცვით.
 */
export function parseReleaseChangelog(rawText?: string | null): string {
  if (!rawText || !rawText.trim()) {
    return DEFAULT_GEORGIAN_CHANGELOG;
  }

  // პირველი ნაბიჯი: ქართული ასოების არსებობის შემოწმება
  if (!HAS_GEORGIAN_REGEX.test(rawText)) {
    return DEFAULT_GEORGIAN_CHANGELOG;
  }

  const lines = normalizeMarkdownLines(rawText)
    // ვტოვებთ იმ სტრიქონებს, რომლებიც რეალურად შეიცავს ქართულ ტექსტს
    .filter((line) => HAS_GEORGIAN_REGEX.test(line))
    .map((line) => applySafeBrandReplacements(line));

  if (lines.length === 0) {
    return DEFAULT_GEORGIAN_CHANGELOG;
  }

  const combined = lines.join('\n').trim();
  return HAS_GEORGIAN_REGEX.test(combined)
    ? combined
    : DEFAULT_GEORGIAN_CHANGELOG;
}

/**
 * აბრუნებს რელიზის ქართულ ცვლილებებს ცალკეული პუნქტების მასივად UI-სთვის.
 */
export function parseChangelogItems(rawText?: string | null): string[] {
  const parsed = parseReleaseChangelog(rawText);
  return parsed
    .split('\n')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}
