import {
  AlignmentType,
  BorderStyle,
  Document,
  HeightRule,
  ImageRun,
  Packer,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from "docx";
import { icon512 } from "../../constants/info";

type ReportRow = {
  field: string;
  target: string;
  content: string;
  total: string;
  intervention1: string;
  intervention2: string;
  intervention3: string;
  intervention4: string;
};

type ReportPdfData = {
  rows: ReportRow[];
  title: string;
  subTitle: string;
  child?: string;
  birthChild?: string;
  teacher?: string;
  rangeTime?: string;
};

const border = {
  top: { style: BorderStyle.SINGLE, size: 1 },
  bottom: { style: BorderStyle.SINGLE, size: 1 },
  left: { style: BorderStyle.SINGLE, size: 1 },
  right: { style: BorderStyle.SINGLE, size: 1 },
};

// A4 ngang: 16838 twip; lề trái + phải: 1000 twip.
// 15800 twip nằm trong vùng in và chia đúng tỷ lệ 4/11/30/20/4/4/4/4/19.
const TABLE_WIDTH = 15800;
const COL = {
  stt: 632,
  field: 1738,
  target: 4740,
  strategy: 3160,
  week: 632,
  evaluation: 3002,
};
const COLUMN_WIDTHS = [
  COL.stt,
  COL.field,
  COL.target,
  COL.strategy,
  COL.week,
  COL.week,
  COL.week,
  COL.week,
  COL.evaluation,
];

const p = (
  text: string,
  options?: {
    bold?: boolean;
    center?: boolean;
    justify?: boolean;
    italic?: boolean;
    size?: number;
    color?: string;
  },
) =>
  new Paragraph({
    alignment: options?.center
      ? AlignmentType.CENTER
      : options?.justify
        ? AlignmentType.JUSTIFIED
        : AlignmentType.LEFT,
    children: String(text || "")
      .split(/\r?\n/)
      .flatMap((line, index, arr) => [
        new TextRun({
          text: line,
          bold: options?.bold,
          italics: options?.italic,
          size: options?.size || 22,
          color: options?.color,
          font: "Times New Roman",
        }),
        ...(index < arr.length - 1 ? [new TextRun({ break: 1 })] : []),
      ]),
  });


const cell = (
  text: string,
  width: number,
  options?: {
    bold?: boolean;
    center?: boolean;
    justify?: boolean;
    rowSpan?: number;
    columnSpan?: number;
    verticalTop?: boolean;
    italic?: boolean;
    size?: number;
  },
) =>
  new TableCell({
    width: { size: width, type: WidthType.PERCENTAGE },
    rowSpan: options?.rowSpan,
    columnSpan: options?.columnSpan,
    verticalAlign: options?.verticalTop
      ? VerticalAlign.TOP
      : VerticalAlign.CENTER,
    margins: { top: 80, bottom: 80, left: 80, right: 80 },
    borders: border,
    children: [
      p(text, {
        bold: options?.bold,
        center: options?.center,
        justify: options?.justify,
        italic: options?.italic,
        size: options?.size || 22,
      }),
    ],
  });

const groupByField = (rows: ReportRow[]) => {
  const map = new Map<string, ReportRow[]>();
  rows.forEach((row) => {
    if (!map.has(row.field)) map.set(row.field, []);
    map.get(row.field)!.push(row);
  });
  return Array.from(map.entries()).map(([field, items]) => ({ field, items }));
};

const getLogoBuffer = async () => {
  const res = await fetch(icon512);
  if (!res.ok) throw new Error(`Không tải được logo NSEdu (${res.status})`);
  return await res.arrayBuffer();
};

export async function generateReportPdfBlob(data: ReportPdfData): Promise<Blob> {
  const groups = groupByField(data.rows);
  const logoBuffer = await getLogoBuffer();

  const tableRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        cell("STT", COL.stt, { bold: true, center: true, rowSpan: 2, size: 23 }),
        cell("Lĩnh\nvực", COL.field, { bold: true, center: true, rowSpan: 2, size: 23 }),
        cell("Mục tiêu/Nội dung\ntrọng tâm", COL.target, {
          bold: true, center: true, rowSpan: 2, size: 23,
        }),
        cell("Hoạt động/chiến lược", COL.strategy, {
          bold: true, center: true, rowSpan: 2, size: 23,
        }),
        cell("Mức độ trẻ thực hiện", COL.week * 4, {
          bold: true, center: true, columnSpan: 4, size: 23,
        }),
        cell("Đánh giá", COL.evaluation, {
          bold: true, center: true, rowSpan: 2, size: 23,
        }),
      ],
    }),
    new TableRow({
      tableHeader: true,
      children: [
        cell("T1", COL.week, { bold: true, center: true }),
        cell("T2", COL.week, { bold: true, center: true }),
        cell("T3", COL.week, { bold: true, center: true }),
        cell("T4", COL.week, { bold: true, center: true }),
      ],
    }),
  ];

  groups.forEach((group, groupIndex) => {
    group.items.forEach((item, itemIndex) => {
      tableRows.push(
        new TableRow({
          height: { value: 520, rule: HeightRule.ATLEAST },
          children: [
            ...(itemIndex === 0
              ? [
                  cell(String(groupIndex + 1), COL.stt, {
                    center: true, rowSpan: group.items.length, verticalTop: true,
                  }),
                  cell(group.field, COL.field, {
                    bold: true, center: true,
                    rowSpan: group.items.length, verticalTop: true,
                  }),
                ]
              : []),
            cell(`${itemIndex + 1}. ${item.target}`, COL.target, { verticalTop: true ,
              justify: true,}),
            cell(item.content || "", COL.strategy, { verticalTop: true ,
              justify: true,}),
            cell(item.intervention1 || "", COL.week, { center: true }),
            cell(item.intervention2 || "", COL.week, { center: true }),
            cell(item.intervention3 || "", COL.week, { center: true }),
            cell(item.intervention4 || "", COL.week, { center: true }),
            cell(item.total || "", COL.evaluation, { verticalTop: true,
              justify: true, }),
          ],
        }),
      );
    });
  });

  // Bảng logo cũng cố định độ rộng, tránh tổng 20% + 85% = 105%.
  const headerTable = new Table({
    width: { size: TABLE_WIDTH, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    columnWidths: [3160, 12640],
    rows: [
      new TableRow({
        height: { value: 1200, rule: HeightRule.ATLEAST },
        children: [
          new TableCell({
            width: { size: 3160, type: WidthType.DXA },
            borders: border,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new ImageRun({ data: logoBuffer, transformation: { width: 60, height: 60 } }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 12640, type: WidthType.DXA },
            borders: border,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              p("TRUNG TÂM HỖ TRỢ PHÁT TRIỂN GIÁO DỤC HOÀ NHẬP NGÔI SAO", {
                bold: true, color: "008000", size: 28,
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.LANDSCAPE },
            margin: { top: 500, right: 500, bottom: 500, left: 500 },
          },
        },
        children: [
          headerTable,
          p(`ĐÁNH GIÁ CAN THIỆP CÁ NHÂN TUẦN ${data.subTitle} THÁNG ${data.title}`, {
            bold: true, center: true, size: 30,
          }),
          p(`Thời gian: ${data.rangeTime || ""}`, {
            italic: true, center: true, size: 24,
          }),
          new Paragraph({ text: "", spacing: { after: 12 } }),
          new Paragraph({
            children: [
              new TextRun({
                text: `Học sinh: ${data.child || ""}`,
                bold: true, size: 24, font: "Times New Roman",
              }),
              new TextRun({
                text: `                                          Ngày sinh: ${data.birthChild || ""}`,
                bold: true, size: 24, font: "Times New Roman",
              }),
            ],
          }),
          new Paragraph({ text: "", spacing: { after: 12 } }),
          p(
            "Mức độ: 0. Không thực hiện             1. Thực hiện với nhiều sự hỗ trợ             2. Thực hiện với ít sự hỗ trợ             3. Tự thực hiện",
            { italic: true, size: 23 },
          ),
          new Paragraph({ text: "" }),
          new Table({
            width: { size: TABLE_WIDTH, type: WidthType.DXA },
            layout: TableLayoutType.FIXED,
            columnWidths: COLUMN_WIDTHS,
            rows: tableRows,
          }),
        ],
      },
    ],
  });

  return await Packer.toBlob(doc);
}
