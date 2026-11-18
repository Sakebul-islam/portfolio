import Hero from "@/components/Hero";
import TechMarquee from "@/components/TechMarquee";
import Work from "@/components/Work";
import About from "@/components/About";
import Experience from "@/components/Experience";
import Learning from "@/components/Learning";
import LatestPosts from "@/components/LatestPosts";
import Contact from "@/components/Contact";
import { getJobs, getProjects, getPublishedPosts } from "@/lib/content";

export default async function Home() {
  const [projects, jobs, posts] = await Promise.all([getProjects(), getJobs(), getPublishedPosts()]);
  return (
    <main>
      <Hero />
      <TechMarquee />
      <Work projects={projects} />
      <About />
      <Experience jobs={jobs} />
      <Learning />
      <LatestPosts posts={posts.slice(0, 3)} />
      <Contact />
    </main>
  );
}
