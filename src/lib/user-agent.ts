/** Browser and operating system names from a user agent string. No imports, so server and browser can share it. */

// First match wins: in-app browsers and Chrome look-alikes come before Chrome, and Chrome before Safari.
const BROWSERS: [RegExp, string][] = [
  [/FBAN|FBAV/, "Facebook app"],
  [/Instagram/, "Instagram app"],
  [/LinkedInApp/, "LinkedIn app"],
  [/Edg(e|A|iOS)?\//, "Edge"],
  [/OPR\/|OPT\/|Opera/, "Opera"],
  [/SamsungBrowser\//, "Samsung Internet"],
  [/YaBrowser\//, "Yandex"],
  [/UCBrowser\//, "UC Browser"],
  [/Vivaldi\//, "Vivaldi"],
  [/Firefox\/|FxiOS\//, "Firefox"],
  [/Chrome\/|CriOS\//, "Chrome"],
  [/Safari\//, "Safari"],
  [/curl|bot|python|node/i, "Script or bot"],
];
const SYSTEMS: [RegExp, string][] = [
  [/Windows/, "Windows"],
  [/Android/, "Android"],
  [/iPhone|iPad|iPod/, "iOS"],
  [/CrOS/, "ChromeOS"],
  [/Mac OS/, "macOS"],
  [/Linux/, "Linux"],
];
const first = (list: [RegExp, string][], ua: string) => list.find(([re]) => re.test(ua))?.[1] ?? "";

export function readUserAgent(ua: string) {
  return { browser: first(BROWSERS, ua) || (ua ? "Other" : ""), os: first(SYSTEMS, ua) };
}

/** "Chrome on Windows" */
export const deviceName = (browser: string, os: string) => [browser, os].filter(Boolean).join(" on ");

export function shortDevice(ua: string) {
  const { browser, os } = readUserAgent(ua);
  return deviceName(browser, os);
}
