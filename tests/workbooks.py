"""Generate independent fixtures and validate browser outputs, with no network."""
from pathlib import Path
import sys, zipfile
import openpyxl, xlsxwriter
qa=Path(__file__).resolve().parents[1]/'.qa'
qa.mkdir(exist_ok=True)

def fixture(name,rows,headers):
    wb=xlsxwriter.Workbook(str(qa/name))
    ws=wb.add_worksheet('回收')
    ws.write_row(0,0,headers)
    ws.write_row(1,0,rows[0])
    ws.write_row(2,0,rows[1])
    ws.set_column(0,0,19)
    ws.freeze_panes(1,1)
    if name=='original.xlsx':
        ws.write_formula(1,4,'=C2*2')
        ws.merge_range('A6:D6','尾注，原表保留')
        wb.add_worksheet('附录').write_string('A1','保持不变')
    else:
        ws.write_string('B2','=这是文本()')
    wb.close()

if '--setup' in sys.argv:
    fixture('original.xlsx',[['0001','原有',10,'底稿'],['0002','保留',11]],['学号','姓名','合计','备注','公式'])
    fixture('new.xlsx',[[0,'这会改成文本','0002','保留',55],[12,'','0001','原有',99]],['合计','备注','学号','姓名','公式'])
else:
    def read(name):
        with zipfile.ZipFile(qa/name) as z: assert z.testzip() is None
        return openpyxl.load_workbook(qa/name)
    demo=read('merged.xlsx')
    ws=demo.active
    assert [ws['E'+str(i)].value for i in range(3,11)]==[118,90,98,80,70,130,50,90]
    assert ws['G8'].value=='周五补发；第二批在途'
    assert ws['G3'].value=='少 2 箱'
    assert ws.freeze_panes=='B3' and ws['F3'].value=='=D3-E3'
    assert ws.data_validations.count==1 and 'A1:G1' in ws.merged_cells
    assert ws['A2'].font.bold and ws['E3'].fill.fgColor.rgb.endswith('EEF4FF')
    assert demo['说明']['A1'].value=='其他工作表保留不变'
    real=read('result.xlsx')
    cur=real.active
    assert cur['A2'].value=='0001' and cur['A3'].value=='0002'
    assert cur['C2'].value==12 and cur['C3'].value==0
    assert cur['D2'].value=='底稿' and cur['D3'].value=='=这是文本()'
    assert cur['D3'].data_type=='s'
    assert cur['E2'].value=='=C2*2' and cur['E3'].value==55
    assert 'A6:D6' in cur.merged_cells and cur.freeze_panes=='B2'
    assert real['附录']['A1'].value=='保持不变'
    with zipfile.ZipFile(qa/'original.xlsx') as a,zipfile.ZipFile(qa/'result.xlsx') as b:
        assert set(a.namelist())==set(b.namelist())
        for name in a.namelist():
            if name not in {'xl/worksheets/sheet1.xml','xl/workbook.xml'}:
                assert a.read(name)==b.read(name),name
    print('PASS readback: XLSX CRC, values, formulas, text, styles, freeze panes, validation, merges, other parts')
