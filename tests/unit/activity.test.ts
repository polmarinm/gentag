import { describe, expect, it } from "vitest";
import { ActivityMeter } from "@/lib/activity";

const s = 1000;

describe("ActivityMeter", () => {
  it("stops counting 30 seconds after the last touch", () => {
    const m = new ActivityMeter(0);
    expect(m.seconds(20 * s)).toBe(20);
    expect(m.seconds(600 * s)).toBe(30);
  });
  it("touching keeps it going, and time away is not added on return", () => {
    const m = new ActivityMeter(0);
    m.touch(25 * s);
    m.touch(50 * s);
    expect(m.seconds(60 * s)).toBe(60);
    m.touch(1000 * s);
    expect(m.seconds(1010 * s)).toBe(80 + 10);
  });
  it("counts listening in full, up to ten minutes without a touch", () => {
    const m = new ActivityMeter(0);
    m.setHandsFree(true, 0);
    expect(m.seconds(300 * s)).toBe(300);
    expect(m.seconds(3600 * s)).toBe(600);
  });
  it("gives 30 seconds after the audio ends", () => {
    const m = new ActivityMeter(0);
    m.setHandsFree(true, 0);
    m.setHandsFree(false, 120 * s);
    expect(m.seconds(500 * s)).toBe(150);
  });
  it("stops at once when the app is hidden", () => {
    const m = new ActivityMeter(0);
    m.hide(10 * s);
    expect(m.seconds(25 * s)).toBe(10);
    m.touch(100 * s);
    expect(m.seconds(105 * s)).toBe(15);
  });
  it("keeps counting hidden while audio plays", () => {
    const m = new ActivityMeter(0);
    m.setHandsFree(true, 0);
    m.hide(10 * s);
    expect(m.seconds(60 * s)).toBe(60);
  });
  it("never goes down if the clock jumps back", () => {
    const m = new ActivityMeter(100 * s);
    expect(m.seconds(110 * s)).toBe(10);
    m.touch(50 * s);
    expect(m.seconds(60 * s)).toBe(10);
  });
});
