# python3 tools/sheet.py out cols a b c  -> shots/out.jpg
import sys
from PIL import Image
o,c,n=sys.argv[1],int(sys.argv[2]),sys.argv[3:]; I=[Image.open(f'shots/{x}.jpg').convert('RGB') for x in n]; W=1900//c; H=int(W*I[0].height/I[0].width); r=-(-len(I)//c)
S=Image.new('RGB',(W*c,H*r)); [S.paste(i.resize((W,H),Image.LANCZOS),((k%c)*W,(k//c)*H)) for k,i in enumerate(I)]; S.save(f'shots/{o}.jpg',quality=90)
