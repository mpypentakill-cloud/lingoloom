import type { AccentDef, LanguageCode, LanguageDef } from '../types';

const accent = (
  id: string,
  zh: string,
  en: string,
  region: string,
  prompt: string,
  speechLang: string,
  voiceA: string,
  voiceB: string,
): AccentDef => ({ id, label: { zh, en }, region, prompt, speechLang, voiceA, voiceB });

export const LANGUAGES: LanguageDef[] = [
  {
    code: 'en',
    badge: 'EN',
    name: { zh: '英语', en: 'English' },
    nativeName: 'English',
    speechLang: 'en-US',
    accents: [
      accent('en-US', '美式英语', 'American English', 'United States', 'General American accent: relaxed, clear and direct, with American vocabulary and idioms.', 'en-US', 'en-US-AvaMultilingualNeural', 'en-US-AndrewMultilingualNeural'),
      accent('en-GB', '英式英语', 'British English', 'United Kingdom', 'Modern southern British accent: crisp, understated and dryly witty, with British vocabulary and turns of phrase.', 'en-GB', 'en-GB-HollieNeural', 'en-GB-OliverNeural'),
      accent('en-AU', '澳式英语', 'Australian English', 'Australia', 'General Australian accent: laid-back, friendly and upbeat, with light Australian slang.', 'en-AU', 'en-AU-NatashaNeural', 'en-AU-WilliamMultilingualNeural'),
      accent('en-IE', '爱尔兰英语', 'Irish English', 'Ireland', 'Irish English accent with a musical lilt and warm, indirect storytelling.', 'en-IE', 'en-IE-EmilyNeural', 'en-IE-ConnorNeural'),
      accent('en-IN', '印度英语', 'Indian English', 'India', 'Indian English accent: clear, expressive and warm, with natural Indian English phrasing.', 'en-IN', 'en-IN-NeerjaNeural', 'en-IN-PrabhatNeural'),
      accent('en-CA', '加拿大英语', 'Canadian English', 'Canada', 'Canadian English accent: friendly and neutral, with Canadian spelling and the occasional “eh”.', 'en-CA', 'en-CA-ClaraNeural', 'en-CA-LiamNeural'),
      accent('en-ZA', '南非英语', 'South African English', 'South Africa', 'South African English accent: warm, direct and lightly musical, with local turns of phrase.', 'en-ZA', 'en-ZA-LeahNeural', 'en-ZA-LukeNeural'),
      accent('en-NG', '尼日利亚英语', 'Nigerian English', 'Nigeria', 'Nigerian English accent: expressive, lively and warm, with Nigerian English rhythm and usage.', 'en-NG', 'en-NG-EzinneNeural', 'en-NG-AbeoNeural'),
    ],
  },
  {
    code: 'es',
    badge: 'ES',
    name: { zh: '西班牙语', en: 'Spanish' },
    nativeName: 'Español',
    speechLang: 'es-ES',
    accents: [
      accent('es-ES', '西班牙西班牙语', 'Castilian Spanish', 'Spain', 'Castilian Spanish from Madrid: clear and animated, with “vosotros” and Spain-specific vocabulary.', 'es-ES', 'es-ES-ElviraNeural', 'es-ES-AlvaroNeural'),
      accent('es-MX', '墨西哥西班牙语', 'Mexican Spanish', 'Mexico', 'Mexican Spanish: warm, melodic and polite, with Mexican expressions and “ustedes”.', 'es-MX', 'es-MX-DaliaNeural', 'es-MX-JorgeNeural'),
      accent('es-AR', '阿根廷西班牙语', 'Argentine Spanish', 'Argentina', 'Rioplatense Spanish from Buenos Aires: sing-song intonation, “vos” and “che”.', 'es-AR', 'es-AR-ElenaNeural', 'es-AR-TomasNeural'),
      accent('es-CO', '哥伦比亚西班牙语', 'Colombian Spanish', 'Colombia', 'Colombian Spanish from Bogotá: clear, courteous and rhythmic, with “usted” used warmly.', 'es-CO', 'es-CO-SalomeNeural', 'es-CO-GonzaloNeural'),
    ],
  },
  {
    code: 'zh',
    badge: '中',
    name: { zh: '中文', en: 'Chinese' },
    nativeName: '中文',
    speechLang: 'zh-CN',
    accents: [
      accent('zh-CN', '普通话', 'Standard Mandarin', 'Beijing / standard', 'Standard Mandarin (Putonghua): clear, natural and friendly, with standard grammar and common colloquialisms.', 'zh-CN', 'zh-CN-XiaoxiaoNeural', 'zh-CN-YunxiNeural'),
      accent('zh-CN-northeast', '东北话', 'Northeastern Mandarin', 'Northeast China', 'Northeastern Mandarin: hearty, humorous and direct, with a light 东北口音 and expressions such as “咋整” and “老铁”.', 'zh-CN', 'zh-CN-liaoning-XiaobeiNeural', 'zh-CN-YunxiNeural'),
      accent('zh-TW', '台湾国语', 'Taiwanese Mandarin', 'Taiwan', 'Taiwanese Mandarin: gentle, warm and polite, with Taiwan vocabulary such as “捷運”, “超商” and “謝謝你喔”.', 'zh-TW', 'zh-TW-HsiaoChenNeural', 'zh-TW-YunJheNeural'),
    ],
  },
  {
    code: 'ja',
    badge: '日',
    name: { zh: '日语', en: 'Japanese' },
    nativeName: '日本語',
    speechLang: 'ja-JP',
    accents: [
      accent('ja-JP', '东京标准语', 'Tokyo Japanese', 'Tokyo', 'Standard Tokyo Japanese: polite, natural and soft, with standard desu/masu forms unless the scene is casual.', 'ja-JP', 'ja-JP-NanamiNeural', 'ja-JP-KeitaNeural'),
      accent('ja-JP-kansai', '关西腔', 'Kansai Japanese', 'Osaka / Kyoto', 'Kansai-ben: warm, funny and expressive, with “なんでやねん”, “あかん”, “おおきに” and Kansai intonation where natural.', 'ja-JP', 'ja-JP-NanamiNeural', 'ja-JP-KeitaNeural'),
    ],
  },
  {
    code: 'fr',
    badge: 'FR',
    name: { zh: '法语', en: 'French' },
    nativeName: 'Français',
    speechLang: 'fr-FR',
    accents: [
      accent('fr-FR', '法国法语', 'Metropolitan French', 'France', 'Metropolitan French: elegant, fluid and natural, with contemporary spoken French.', 'fr-FR', 'fr-FR-YvetteNeural', 'fr-FR-YvesNeural'),
      accent('fr-CA', '魁北克法语', 'Québécois French', 'Québec', 'Québécois French: warm and lively, with Québec vocabulary and expressions used naturally.', 'fr-CA', 'fr-CA-SylvieNeural', 'fr-CA-AntoineNeural'),
    ],
  },
  {
    code: 'de',
    badge: 'DE',
    name: { zh: '德语', en: 'German' },
    nativeName: 'Deutsch',
    speechLang: 'de-DE',
    accents: [
      accent('de-DE', '德国标准德语', 'Standard German', 'Germany', 'Standard German (Hochdeutsch): clear, direct and friendly, with natural everyday German.', 'de-DE', 'de-DE-TanjaNeural', 'de-DE-ChristophNeural'),
      accent('de-AT', '奥地利德语', 'Austrian German', 'Austria', 'Austrian German: softer and more melodic, with Austrian vocabulary and a polite Viennese warmth.', 'de-AT', 'de-AT-IngridNeural', 'de-AT-JonasNeural'),
    ],
  },
  {
    code: 'ko',
    badge: 'KO',
    name: { zh: '韩语', en: 'Korean' },
    nativeName: '한국어',
    speechLang: 'ko-KR',
    accents: [
      accent('ko-KR', '首尔标准语', 'Seoul Korean', 'Seoul', 'Standard Seoul Korean: natural, polite and expressive, with contemporary colloquial speech.', 'ko-KR', 'ko-KR-SunHiNeural', 'ko-KR-InJoonNeural'),
      accent('ko-KR-busan', '釜山方言', 'Busan Korean', 'Busan', 'Busan dialect: warm, bold and rhythmic, with a light satoori and friendly banter.', 'ko-KR', 'ko-KR-SunHiNeural', 'ko-KR-InJoonNeural'),
    ],
  },
  {
    code: 'it',
    badge: 'IT',
    name: { zh: '意大利语', en: 'Italian' },
    nativeName: 'Italiano',
    speechLang: 'it-IT',
    accents: [
      accent('it-IT', '标准意大利语', 'Standard Italian', 'Italy', 'Standard Italian: musical, warm and expressive, with natural hand-gesture energy in the phrasing.', 'it-IT', 'it-IT-IsabellaNeural', 'it-IT-DiegoNeural'),
      accent('it-IT-toscana', '托斯卡纳口音', 'Tuscan Italian', 'Tuscany', 'Tuscan Italian: warm, earthy and idiomatic, with a light Tuscan “c” aspiration and local expressions.', 'it-IT', 'it-IT-IsabellaNeural', 'it-IT-DiegoNeural'),
    ],
  },
  {
    code: 'pt',
    badge: 'PT',
    name: { zh: '葡萄牙语', en: 'Portuguese' },
    nativeName: 'Português',
    speechLang: 'pt-BR',
    accents: [
      accent('pt-BR', '巴西葡萄牙语', 'Brazilian Portuguese', 'Brazil', 'Brazilian Portuguese: open, friendly and melodic, with Brazilian vocabulary and informal warmth.', 'pt-BR', 'pt-BR-FranciscaNeural', 'pt-BR-AntonioNeural'),
      accent('pt-PT', '欧洲葡萄牙语', 'European Portuguese', 'Portugal', 'European Portuguese: softer and more closed, with Portuguese vocabulary and understated courtesy.', 'pt-PT', 'pt-PT-RaquelNeural', 'pt-PT-DuarteNeural'),
    ],
  },
];

export const LANGUAGE_MAP: Record<LanguageCode, LanguageDef> = Object.fromEntries(
  LANGUAGES.map((language) => [language.code, language]),
) as Record<LanguageCode, LanguageDef>;

export function getLanguage(code: LanguageCode): LanguageDef {
  return LANGUAGE_MAP[code] ?? LANGUAGE_MAP.en;
}

export function getAccent(language: LanguageCode, accentId?: string): AccentDef {
  const def = getLanguage(language);
  return def.accents.find((item) => item.id === accentId) ?? def.accents[0];
}

export function getAccentByAnyId(accentId?: string): AccentDef | undefined {
  for (const language of LANGUAGES) {
    const found = language.accents.find((item) => item.id === accentId);
    if (found) return found;
  }
  return undefined;
}

export function languageNameForPrompt(code: LanguageCode, uiLocale: 'zh' | 'en'): string {
  return getLanguage(code).name[uiLocale];
}
