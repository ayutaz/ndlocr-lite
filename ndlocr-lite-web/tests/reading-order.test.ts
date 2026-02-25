import { describe, it, expect } from 'vitest';
import { evalXml, getOrderedLines } from '../src/core/reading-order';

describe('evalXml', () => {
  it('単純なXMLにORDER属性を設定する', () => {
    const xml = `<OCRDATASET>
<PAGE IMAGENAME="test.jpg" WIDTH="1000" HEIGHT="800">
  <TEXTBLOCK CONF="0.95">
    <LINE TYPE="本文" X="100" Y="100" WIDTH="400" HEIGHT="30" CONF="0.9" PRED_CHAR_CNT="3.000"></LINE>
    <LINE TYPE="本文" X="100" Y="150" WIDTH="400" HEIGHT="30" CONF="0.9" PRED_CHAR_CNT="3.000"></LINE>
    <SHAPE><POLYGON POINTS="100,100,100,180,500,180,500,100"/></SHAPE>
  </TEXTBLOCK>
</PAGE>
</OCRDATASET>`;

    const result = evalXml(xml);
    expect(result).toContain('ORDER');
    expect(result).toContain('LINE');
  });

  it('複数のテキストブロックを正しくソートする', () => {
    const xml = `<OCRDATASET>
<PAGE IMAGENAME="test.jpg" WIDTH="2000" HEIGHT="1000">
  <TEXTBLOCK CONF="0.95">
    <LINE TYPE="本文" X="100" Y="100" WIDTH="400" HEIGHT="30" CONF="0.9" PRED_CHAR_CNT="3.000"></LINE>
    <SHAPE><POLYGON POINTS="100,100,100,130,500,130,500,100"/></SHAPE>
  </TEXTBLOCK>
  <TEXTBLOCK CONF="0.90">
    <LINE TYPE="本文" X="100" Y="500" WIDTH="400" HEIGHT="30" CONF="0.9" PRED_CHAR_CNT="3.000"></LINE>
    <SHAPE><POLYGON POINTS="100,500,100,530,500,530,500,500"/></SHAPE>
  </TEXTBLOCK>
  <TEXTBLOCK CONF="0.90">
    <LINE TYPE="本文" X="800" Y="100" WIDTH="400" HEIGHT="30" CONF="0.9" PRED_CHAR_CNT="3.000"></LINE>
    <SHAPE><POLYGON POINTS="800,100,800,130,1200,130,1200,100"/></SHAPE>
  </TEXTBLOCK>
</PAGE>
</OCRDATASET>`;

    const result = evalXml(xml);
    expect(result).toContain('ORDER');
  });
});

describe('getOrderedLines', () => {
  it('LINE要素の情報を取得する', () => {
    const xml = `<OCRDATASET>
<PAGE IMAGENAME="test.jpg" WIDTH="1000" HEIGHT="800">
  <TEXTBLOCK CONF="0.95">
    <LINE TYPE="本文" X="100" Y="100" WIDTH="400" HEIGHT="30" CONF="0.9" PRED_CHAR_CNT="3.000" ORDER="0"></LINE>
    <LINE TYPE="本文" X="100" Y="150" WIDTH="400" HEIGHT="30" CONF="0.9" PRED_CHAR_CNT="3.000" ORDER="1"></LINE>
    <SHAPE><POLYGON POINTS="100,100,100,180,500,180,500,100"/></SHAPE>
  </TEXTBLOCK>
</PAGE>
</OCRDATASET>`;

    const lines = getOrderedLines(xml);
    expect(lines).toHaveLength(2);
    expect(lines[0].x).toBe(100);
    expect(lines[0].y).toBe(100);
    expect(lines[0].width).toBe(400);
    expect(lines[0].height).toBe(30);
    expect(lines[0].predCharCount).toBe(3);
  });
});
