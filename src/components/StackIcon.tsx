import type { IconType } from "react-icons";
import {
  SiDocker, SiDrizzle, SiExpress, SiFigma, SiFirebase, SiGit, SiJavascript, SiLangchain,
  SiMongodb, SiNextdotjs, SiNginx, SiNodedotjs, SiPostgresql, SiReact, SiStripe,
  SiTailwindcss, SiTypescript, SiVercel,
} from "react-icons/si";

export const stackIcons: Record<string, { Icon: IconType; color: string }> = {
  React: { Icon: SiReact, color: "#61DAFB" },
  "Next.js": { Icon: SiNextdotjs, color: "#ffffff" },
  TypeScript: { Icon: SiTypescript, color: "#3178C6" },
  JavaScript: { Icon: SiJavascript, color: "#F7DF1E" },
  "Node.js": { Icon: SiNodedotjs, color: "#5FA04E" },
  Express: { Icon: SiExpress, color: "#ffffff" },
  MongoDB: { Icon: SiMongodb, color: "#47A248" },
  PostgreSQL: { Icon: SiPostgresql, color: "#4169E1" },
  Drizzle: { Icon: SiDrizzle, color: "#C5F74F" },
  Tailwind: { Icon: SiTailwindcss, color: "#06B6D4" },
  Firebase: { Icon: SiFirebase, color: "#FFCA28" },
  Stripe: { Icon: SiStripe, color: "#635BFF" },
  Docker: { Icon: SiDocker, color: "#2496ED" },
  Nginx: { Icon: SiNginx, color: "#009639" },
  LangChain: { Icon: SiLangchain, color: "#7FD1AE" },
  Git: { Icon: SiGit, color: "#F05032" },
  Figma: { Icon: SiFigma, color: "#F24E1E" },
  Vercel: { Icon: SiVercel, color: "#ffffff" },
};

export function StackIcon({ name, className, style }: { name: string; className?: string; style?: React.CSSProperties }) {
  const entry = stackIcons[name];
  if (!entry) return null;
  const { Icon } = entry;
  return <Icon aria-hidden className={className} style={style} />;
}
