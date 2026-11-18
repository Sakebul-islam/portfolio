/** next/image can only optimize local files and hosts listed in next.config (Cloudinary).
 *  Anything else (a pasted URL from another site) is shown as-is instead of crashing the page. */
export const canOptimize = (src: string) => src.startsWith("/") || /^https:\/\/res\.cloudinary\.com\//.test(src);
