import Image from "next/image";
import photo from "../../public/author.jpg";

/** Round author photo — your real photo (from your GitHub profile) with its natural background. */
export default function AuthorAvatar({ className = "size-9", priority = false }: { className?: string; priority?: boolean }) {
  return (
    <span className={`relative inline-block shrink-0 overflow-hidden rounded-full ring-1 ring-paper/20 ${className}`}>
      <Image src={photo} alt="Sakebul Islam" fill sizes="96px" preload={priority} className="object-cover" />
    </span>
  );
}
