import type { IconType } from "react-icons";
import {
  SiDocker, SiDrizzle, SiExpress, SiFigma, SiFirebase, SiGit, SiJavascript, SiLangchain,
  SiAxios, SiMongodb, SiNextdotjs, SiNginx, SiNodedotjs, SiPostgresql, SiPrisma, SiReact, SiRedis, SiShadcnui, SiStripe,
  SiTailwindcss, SiTypescript, SiVercel,
} from "react-icons/si";

export const stackIcons: Record<string, { Icon: IconType; color: string }> = {
  React: { Icon: SiReact, color: "#61DAFB" },
  "Next.js": { Icon: SiNextdotjs, color: "var(--paper)" },
  TypeScript: { Icon: SiTypescript, color: "#3178C6" },
  JavaScript: { Icon: SiJavascript, color: "#F7DF1E" },
  "Node.js": { Icon: SiNodedotjs, color: "#5FA04E" },
  Express: { Icon: SiExpress, color: "var(--paper)" },
  "Express.js": { Icon: SiExpress, color: "var(--paper)" },
  Redis: { Icon: SiRedis, color: "#FF4438" },
  "shadcn/ui": { Icon: SiShadcnui, color: "var(--paper)" },
  Axios: { Icon: SiAxios, color: "#5A29E4" },
  MongoDB: { Icon: SiMongodb, color: "#47A248" },
  PostgreSQL: { Icon: SiPostgresql, color: "#4169E1" },
  Prisma: { Icon: SiPrisma, color: "var(--paper)" },
  Drizzle: { Icon: SiDrizzle, color: "#C5F74F" },
  Tailwind: { Icon: SiTailwindcss, color: "#06B6D4" },
  Firebase: { Icon: SiFirebase, color: "#FFCA28" },
  Stripe: { Icon: SiStripe, color: "#635BFF" },
  Docker: { Icon: SiDocker, color: "#2496ED" },
  Nginx: { Icon: SiNginx, color: "#009639" },
  LangChain: { Icon: SiLangchain, color: "#7FD1AE" },
  Git: { Icon: SiGit, color: "#F05032" },
  Figma: { Icon: SiFigma, color: "#F24E1E" },
  Vercel: { Icon: SiVercel, color: "var(--paper)" },
};

export function StackIcon({ name, className, style }: { name: string; className?: string; style?: React.CSSProperties }) {
  const entry = stackIcons[name];
  if (!entry) return null;
  const { Icon } = entry;
  return <Icon aria-hidden className={className} style={style} />;
}
