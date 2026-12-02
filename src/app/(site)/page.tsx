import Hero from "@/components/Hero";
import TechMarquee from "@/components/TechMarquee";
import Work from "@/components/Work";
import About from "@/components/About";
import Experience from "@/components/Experience";
import Learning from "@/components/Learning";
import LatestPosts from "@/components/LatestPosts";
import Contact from "@/components/Contact";
import Testimonials from "@/components/Testimonials";
import { getFeaturedProjects, getJobs, getProjects, getPublishedPosts } from "@/lib/content";
import { getApprovedTestimonials } from "@/lib/testimonials";

export default async function Home() {
  const [featured, all, jobs, posts, testimonials] = await Promise.all([
    getFeaturedProjects(),
    getProjects(),
    getJobs(),
    getPublishedPosts(),
    getApprovedTestimonials(),
  ]);
  return (
    <main>
      <Hero />
      <TechMarquee />
      <About />
      <Experience jobs={jobs} />
      <Work projects={featured.slice(0, 3)} total={all.length} />
      <Learning />
      <LatestPosts posts={posts.slice(0, 3)} />
      <Testimonials items={testimonials} />
      <Contact />
    </main>
  );
}
