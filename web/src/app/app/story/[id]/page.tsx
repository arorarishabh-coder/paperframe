import { notFound } from "next/navigation";
import { requirePageUser } from "@/lib/auth";
import { noteRead } from "@/lib/story";
import { storyById } from "@/render/story";
import { STORY_ART_VERSION } from "@/render/story/parts";
import { StoryReader } from "../reader";
import ui from "../../ui.module.css";

export const metadata = { title: "Story · Paperframe" };

/** "Read here": the book on the phone only (the frame keeps its pages). */
export default async function ReadHere({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await requirePageUser();
  const { id } = await params;
  const story = storyById(id);
  if (!story) notFound();
  await noteRead(user.id, id, 0, true).catch(() => {}); // reading here counts in the library too
  return (
    <div className={ui.page}>
      <StoryReader title={story.title} pages={story.pages.map((_, i) => `/api/story/page/${id}/${i}?v=${STORY_ART_VERSION}`)} startPage={0} instant mode="phone" />
    </div>
  );
}
