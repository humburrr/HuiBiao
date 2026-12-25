"""Generate anonymous sample workbooks locally. Also used for browser tests."""
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
import json, base64, sys
folder=Path(__file__).resolve().parents[1]
(folder/'.qa').mkdir(exist_ok=True)
labels=['门店编号','门店名称','负责人','计划到货','实到数量','差额','备注']
data=[
['HZ01','杭州湖滨店','陆苒',120,None,None,'周一收货'],
['HZ02','杭州城西店','许晨',90,None,None,''],
['NJ01','南京新街口店','陈颖',100,None,None,''],
['SZ01','苏州中心店','沈舟',80,None,None,''],
['NB01','宁波东部店','姜宁',70,None,None,''],
['SH01','上海静安店','白川',150,None,None,''],
['SH02','上海徐汇店','赵临',100,None,None,'分两批到货'],
['WX01','无锡滨湖店','林芷',90,None,None,'']]
def create(name,order,changes,cols=None):
    wb=Workbook()
    s=wb.active
    s.title='门店收货'
    cols=cols or list(range(7))
    s.merge_cells('A1:G1')
    s['A1']='华东区门店收货跟进表   /   示例'
    s['A1'].font=Font(bold=True,size=15,color='213971')
    s.row_dimensions[1].height=30
    s.append([labels[j] for j in cols])
    for cell in s[2]:
        cell.fill=PatternFill('solid',fgColor='263F87')
        cell.font=Font(color='FFFFFF',bold=True)
    for i in order:
        a=list(data[i]) if i<len(data) else ['TEST','未登记店','陈新',1,None,None,'']
        for k,v in changes.get(i,{}).items(): a[k]=v
        row=s.max_row+1
        a[5]='=D%d-E%d'%(row,row)
        s.append([a[k] for k in cols])
        for cell in s[row]:
            cell.alignment=Alignment(vertical='center')
            if row%2: cell.fill=PatternFill('solid',fgColor='EEF4FF')
        s.row_dimensions[row].height=22
    for i,width in enumerate([18,22,16,15,15,14,34],1):s.column_dimensions[get_column_letter(i)].width=width
    s.freeze_panes='B3'
    val=DataValidation(type='whole',operator='greaterThanOrEqual',formula1=0)
    val.add('E3:E10')
    s.add_data_validation(val)
    wb.create_sheet('说明')['A1']='其他工作表保留不变'
    path=folder/'.qa'/name
    wb.save(path)
    return [name,base64.b64encode(path.read_bytes()).decode('ascii')]
samples=[create('华东门店收货总表.xlsx',range(8),{}),
    create('杭州组回填.xlsx',[1,0,4],{0:{4:118,6:'少 2 箱'},1:{4:90},4:{4:70}}),
    create('区域运营复核.xlsx',[3,2,0,5,6],{0:{4:120},3:{4:80},2:{4:98},5:{6:'周五补发'},6:{4:50}},[1,0,2,3,4,5,6]),
    create('仓库反馈.xlsx',[6,7,5,2,8],{6:{4:50},7:{4:90},5:{6:'第二批在途',4:130},2:{4:98,6:'返仓 2 箱'}})]
if '--fixtures' not in sys.argv:
    (folder/'src'/'examples.json').write_text(json.dumps(samples,ensure_ascii=False),encoding='utf-8')
