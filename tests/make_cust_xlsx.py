from openpyxl import Workbook
wb = Workbook()
ws = wb.active
for r in [["Customer", "Team"], ["TEST_UIC_1", ""], ["TEST_UIC_2", "BogusTeam"], ["test_uic_1", ""]]:
    ws.append(r)
wb.save("/tmp/test_customers.xlsx")
print("ok")
