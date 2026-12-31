// 出口国家展示：以 Cloudflare trace 的 colo（机房）所在国家为准，不用任何 IP 数据库。
// WARP 出口是 Cloudflare anycast 网段，IP 库对这类网段的省市归属估算不准
// （曾把美国出口估成中国江苏南京），故只显示 trace 给出的出口国家与机房，ISP 固定 Cloudflare。

// trace loc 国家代码 -> 中文名（常用表自研，未收录的直接显示代码）
const COUNTRY_NAMES: Record<string, string> = {
  US: "美国", CA: "加拿大", MX: "墨西哥", BR: "巴西", AR: "阿根廷", CL: "智利", CO: "哥伦比亚", PE: "秘鲁",
  GB: "英国", IE: "爱尔兰", FR: "法国", DE: "德国", NL: "荷兰", BE: "比利时", LU: "卢森堡", ES: "西班牙",
  PT: "葡萄牙", IT: "意大利", CH: "瑞士", AT: "奥地利", CZ: "捷克", PL: "波兰", SK: "斯洛伐克", HU: "匈牙利",
  RO: "罗马尼亚", BG: "保加利亚", GR: "希腊", HR: "克罗地亚", RS: "塞尔维亚", SI: "斯洛文尼亚",
  SE: "瑞典", NO: "挪威", DK: "丹麦", FI: "芬兰", IS: "冰岛", EE: "爱沙尼亚", LV: "拉脱维亚", LT: "立陶宛",
  UA: "乌克兰", RU: "俄罗斯", TR: "土耳其",
  JP: "日本", KR: "韩国", CN: "中国", HK: "中国香港", TW: "中国台湾", MO: "中国澳门",
  SG: "新加坡", MY: "马来西亚", TH: "泰国", VN: "越南", PH: "菲律宾", ID: "印度尼西亚",
  IN: "印度", PK: "巴基斯坦", BD: "孟加拉国", LK: "斯里兰卡", NP: "尼泊尔",
  AE: "阿联酋", QA: "卡塔尔", SA: "沙特阿拉伯", IL: "以色列", KW: "科威特", OM: "阿曼", BH: "巴林",
  AU: "澳大利亚", NZ: "新西兰",
  EC: "厄瓜多尔", UY: "乌拉圭", PY: "巴拉圭", TZ: "坦桑尼亚", ET: "埃塞俄比亚",
  ZA: "南非", NG: "尼日利亚", KE: "肯尼亚", EG: "埃及", MA: "摩洛哥", GH: "加纳", TN: "突尼斯", DZ: "阿尔及利亚",
};

// Cloudflare colo 代码 -> [城市, 国家代码]（常用机房表自研，未收录的显示代码本身）
const COLO_CITIES: Record<string, [string, string]> = {
  // 北美
  LAX: ["洛杉矶", "US"], SJC: ["圣何塞", "US"], SEA: ["西雅图", "US"], PDX: ["波特兰", "US"],
  SLC: ["盐湖城", "US"], DEN: ["丹佛", "US"], PHX: ["凤凰城", "US"], LAS: ["拉斯维加斯", "US"],
  DFW: ["达拉斯", "US"], IAH: ["休斯顿", "US"], AUS: ["奥斯汀", "US"], ORD: ["芝加哥", "US"],
  MSP: ["明尼阿波利斯", "US"], DTW: ["底特律", "US"], ATL: ["亚特兰大", "US"], MIA: ["迈阿密", "US"],
  IAD: ["阿什本", "US"], EWR: ["纽瓦克", "US"], JFK: ["纽约", "US"], LGA: ["纽约", "US"],
  BOS: ["波士顿", "US"], CLT: ["夏洛特", "US"], BNA: ["纳什维尔", "US"], STL: ["圣路易斯", "US"],
  MCI: ["堪萨斯城", "US"], IND: ["印第安纳波利斯", "US"], CMH: ["哥伦布", "US"], PIT: ["匹兹堡", "US"],
  YYZ: ["多伦多", "CA"], YVR: ["温哥华", "CA"], YUL: ["蒙特利尔", "CA"], YYC: ["卡尔加里", "CA"],
  MEX: ["墨西哥城", "MX"], QRO: ["克雷塔罗", "MX"],
  // 南美
  GRU: ["圣保罗", "BR"], GIG: ["里约热内卢", "BR"], FOR: ["福塔雷萨", "BR"], POA: ["阿雷格里港", "BR"],
  SCL: ["圣地亚哥", "CL"], BOG: ["波哥大", "CO"], LIM: ["利马", "PE"], EZE: ["布宜诺斯艾利斯", "AR"],
  UIO: ["基多", "EC"], MVD: ["蒙得维的亚", "UY"], ASU: ["亚松森", "PY"],
  // 欧洲
  LHR: ["伦敦", "GB"], MAN: ["曼彻斯特", "GB"], DUB: ["都柏林", "IE"], CDG: ["巴黎", "FR"],
  FRA: ["法兰克福", "DE"], MUC: ["慕尼黑", "DE"], BER: ["柏林", "DE"], HAM: ["汉堡", "DE"],
  AMS: ["阿姆斯特丹", "NL"], BRU: ["布鲁塞尔", "BE"], LUX: ["卢森堡", "LU"],
  MAD: ["马德里", "ES"], BCN: ["巴塞罗那", "ES"], LIS: ["里斯本", "PT"],
  MXP: ["米兰", "IT"], FCO: ["罗马", "IT"], ZRH: ["苏黎世", "CH"], GVA: ["日内瓦", "CH"],
  VIE: ["维也纳", "AT"], PRG: ["布拉格", "CZ"], WAW: ["华沙", "PL"], BTS: ["布拉迪斯拉发", "SK"],
  BUD: ["布达佩斯", "HU"], OTP: ["布加勒斯特", "RO"], SOF: ["索非亚", "BG"], ATH: ["雅典", "GR"],
  ZAG: ["萨格勒布", "HR"], BEG: ["贝尔格莱德", "RS"], LJU: ["卢布尔雅那", "SI"],
  ARN: ["斯德哥尔摩", "SE"], OSL: ["奥斯陆", "NO"], CPH: ["哥本哈根", "DK"], HEL: ["赫尔辛基", "FI"],
  KEF: ["雷克雅未克", "IS"], TLL: ["塔林", "EE"], RIX: ["里加", "LV"], VNO: ["维尔纽斯", "LT"],
  KBP: ["基辅", "UA"], IST: ["伊斯坦布尔", "TR"],
  // 亚洲
  NRT: ["东京", "JP"], HND: ["东京", "JP"], KIX: ["大阪", "JP"], ICN: ["首尔", "KR"],
  HKG: ["香港", "HK"], TPE: ["台北", "TW"], SIN: ["新加坡", "SG"], KUL: ["吉隆坡", "MY"],
  BKK: ["曼谷", "TH"], SGN: ["胡志明市", "VN"], HAN: ["河内", "VN"], MNL: ["马尼拉", "PH"],
  CGK: ["雅加达", "ID"], DEL: ["德里", "IN"], BOM: ["孟买", "IN"], BLR: ["班加罗尔", "IN"],
  MAA: ["金奈", "IN"], HYD: ["海得拉巴", "IN"], CCU: ["加尔各答", "IN"], AMD: ["艾哈迈达巴德", "IN"],
  CMB: ["科伦坡", "LK"], DAC: ["达卡", "BD"], KHI: ["卡拉奇", "PK"], LHE: ["拉合尔", "PK"],
  DXB: ["迪拜", "AE"], DOH: ["多哈", "QA"], TLV: ["特拉维夫", "IL"], KWI: ["科威特城", "KW"],
  MCT: ["马斯喀特", "OM"], BAH: ["麦纳麦", "BH"], RUH: ["利雅得", "SA"], JED: ["吉达", "SA"],
  // 大洋洲 / 非洲
  SYD: ["悉尼", "AU"], MEL: ["墨尔本", "AU"], BNE: ["布里斯班", "AU"], PER: ["珀斯", "AU"],
  ADL: ["阿德莱德", "AU"], CBR: ["堪培拉", "AU"], AKL: ["奥克兰", "NZ"], WLG: ["惠灵顿", "NZ"],
  JNB: ["约翰内斯堡", "ZA"], CPT: ["开普敦", "ZA"], DUR: ["德班", "ZA"], NBO: ["内罗毕", "KE"],
  LOS: ["拉各斯", "NG"], ACC: ["阿克拉", "GH"], CAI: ["开罗", "EG"], CMN: ["卡萨布兰卡", "MA"],
  TUN: ["突尼斯", "TN"], ALG: ["阿尔及尔", "DZ"], DAR: ["达累斯萨拉姆", "TZ"], ADD: ["亚的斯亚贝巴", "ET"],
};

export interface ExitLocation {
  text: string;          // 展示文本，如「美国 · LAX 洛杉矶」
  country: string; countryCode: string;
  colo: string; coloCity: string;
  isp: string;           // 固定 Cloudflare
}

export function buildExitLocation(locRaw: string, coloRaw: string): ExitLocation {
  // loc/colo 净化：只接受字母数字代码，防异常值注入展示/订阅节点名
  const colo = /^[A-Z0-9]{2,8}$/.test(String(coloRaw || "").trim().toUpperCase())
    ? String(coloRaw).trim().toUpperCase() : "";
  const coloInfo = COLO_CITIES[colo];
  // 国家以 colo 机房所在国家为准：trace loc 是客户端归属地，
  // 会出现 loc=CN + colo=LAX 的矛盾组合（显示成「中国 · LAX 洛杉矶」）。
  // colo 未收录时才回退 loc。
  const locClean = String(locRaw || "").trim().toUpperCase();
  const loc = coloInfo?.[1] || (/^[A-Z]{2,3}$/.test(locClean) ? locClean : "");
  const country = COUNTRY_NAMES[loc] || loc;
  const coloCity = coloInfo?.[0] || "";
  const coloText = colo ? (coloCity ? `${colo} ${coloCity}` : `${colo} 机房`) : "";
  return {
    text: [country, coloText].filter(Boolean).join(" · "),
    country, countryCode: loc, colo, coloCity,
    isp: loc || colo ? "Cloudflare" : "",
  };
}
