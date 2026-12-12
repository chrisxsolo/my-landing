import { it, expect,vi,afterEach } from "vitest";
import { extractOnce } from "@/lib/crmOrchestration/extraction";
import type { EmailModelCaller } from "@/lib/ai/emailModel";
afterEach(()=>vi.unstubAllEnvs());
const input = {id:"aa",text:"My suggestion is 60-minute graduation session at SJSU on May 5, 2028 at 3:30 pm PT."};
const good:EmailModelCaller = async () => ({model:"claude-sonnet-5-5",text:"{}",durationMs:12,stopReason:"end_turn",
  usage:{input_tokens:120,output_tokens:16,cache_creation_input_tokens:0,cache_read_input_tokens:0}});
it("never spends without a separate reservation and never uses a fallback",async()=>{
  const call = vi.fn(good);
  const meter = { reserve:vi.fn(async()=>false), settle:vi.fn(async()=>true) };
  expect(await extractOnce(input,meter,call)).toBeNull();
  expect(call).not.toHaveBeenCalled();
  vi.stubEnv("CRM_EXTRACTION_ENABLED","true");
  vi.stubEnv("CRM_EXTRACTION_DAILY_USD","0.10");
  vi.stubEnv("INBOX_ASSISTANT_AI_APPROVED","true");
  vi.stubEnv("ANTHROPIC_API_KEY",crypto.randomUUID());
  expect(await extractOnce(input,meter,call)).toBeNull();
  expect(call).not.toHaveBeenCalled();
  meter.reserve.mockResolvedValue(true);
  expect(await extractOnce(input,meter,call)).toBe("{}");
  expect(meter.settle).toHaveBeenCalledOnce();
  for(const status of [401,429]) {
    call.mockRejectedValueOnce({status});
    expect(await extractOnce(input,meter,call)).toBeNull();
  }
  expect(call).toHaveBeenCalledTimes(3);
  expect(meter.settle).toHaveBeenCalledOnce();
});
