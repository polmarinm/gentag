import { expect, it } from "vitest";
import { originOf } from "@/lib/origin";

it("takes the address of the database however it was copied", () => {
  for (const end of ["", "/", "/rest/v1/", "/rest/v1", " "]) expect(originOf(`https://abc.supabase.co${end}`)).toBe("https://abc.supabase.co");
  expect(originOf("http://127.0.0.1:54321")).toBe("http://127.0.0.1:54321");
});
