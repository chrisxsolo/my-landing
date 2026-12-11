import { describe, expect, it } from "vitest";
import { C } from "@/lib/colors";

const T = C.admin;
function rgb(color: string): number[] {
  if (color.startsWith('#')) return color.slice(1).match(/../g)!.map(channel => parseInt(channel,16)).concat(1);
  const channels=color.match(/[\d.]+/g)!.map(Number);
  return channels.length === 3 ? [...channels,1] : channels;
}
function over(foreground: string, background: number[]) {
  const value=rgb(foreground);
  return value.slice(0,3).map((channel,i)=>channel*value[3]+background[i]*(1-value[3])).concat(1);
}
function luminance(color: number[]) {
  return color.slice(0,3).map(channel=>channel/255).map(channel=>channel<=0.04045?channel/12.92:((channel+0.055)/1.055)**2.4)
    .reduce((sum,channel,i)=>sum+channel*[0.2126,0.7152,0.0722][i],0);
}
function contrast(foreground: string, background: number[]) {
  const [high,low]=[luminance(over(foreground,background)),luminance(background)].sort((a,b)=>b-a);
  return (high+0.05)/(low+0.05);
}
const panel=over(T.panel,rgb(T.page));
const surfaces=[rgb(T.page),rgb(T.panelSolid),panel,over(T.inset,panel),over(T.insetStrong,panel),over(T.panelHover,panel)];

describe('Darkroom semantic contrast',()=>{
  for(const key of ['ink','inkSoft','inkFaint','placeholder','link','disabled'] as const) {
    it(`${key} is normal-text readable on page, panels, selected and hovered surfaces`,()=>{
      for(const surface of surfaces) expect(contrast(T[key],surface),key).toBeGreaterThanOrEqual(4.5);
    });
  }
  for(const tone of ['green','amber','red','blue','violet'] as const) {
    it(`${tone} text remains readable on its tinted status background`,()=>{
      expect(contrast(T[tone],over(T[`${tone}Bg`],panel))).toBeGreaterThanOrEqual(4.5);
    });
  }
  it('interactive boundaries and focus rings reach 3:1',()=>{
    for(const surface of surfaces) {
      expect(contrast(T.controlBorder,surface)).toBeGreaterThanOrEqual(3);
      expect(contrast(T.action,surface)).toBeGreaterThanOrEqual(3);
    }
  });
  it('primary and hovered actions keep readable text',()=>{
    for(const fill of [T.action,T.actionHover,T.green]) expect(contrast(T.actionText,rgb(fill))).toBeGreaterThanOrEqual(4.5);
  });
});
