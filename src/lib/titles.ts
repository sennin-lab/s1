import { MODES, makeTitle, type Route } from "./api";
import { NEW_TITLE } from "../constants";

/** 会話の内容から、AI に付けてもらうタイトルを決めて保存する */
export async function autoTitle(
  route: Route,
  chatId: number,
  userText: string,
  replyText: string,
  setTitle: (id: number, title: string, titled: boolean) => void,
) {
  const fallback = userText.replace(/\s+/g, " ").trim().slice(0, 16) || NEW_TITLE;
  try {
    const t = await makeTitle(route, MODES[0].model, userText, replyText);
    setTitle(chatId, t || fallback, true);
  } catch {
    setTitle(chatId, fallback, true);
  }
}
