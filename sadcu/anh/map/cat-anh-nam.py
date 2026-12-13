# Map từ ảnh Nam gửi: cắt đúng một chu kỳ lặp (gốc ô ở góc dưới trái = góc viên / đỉnh ván), lưu JPEG nhẹ.
import sys, math
from PIL import Image
SRC='/home/claude/w/'; OUT=sys.argv[1]; s2=math.sqrt(2)
def cut(f, box, name, maxd=1024, q=84):
    im=Image.open(SRC+f).convert('RGB'); x0,y0,x1,y1=box
    w,h=x1-x0,y1-y0; k=min(1, maxd/max(w,h)); W,H=max(1,round(w*k)),max(1,round(h*k))
    t=im.transform((W,H), Image.EXTENT, box, Image.BICUBIC)
    t.save(f'{OUT}/{name}.jpg', quality=q, optimize=True, progressive=True); print(name, (W,H))


cut('n1.jpg',(0,0,478,477),'terrazzo-xam-600')
cut('n6.webp',(0,0,736,1449),'terrazzo-xam-600x1200')
cut('n2.jpg',(1,162,1+14*42.43,672),'kitkat-trang-75x300')
cut('n3.png',(0,0,512,512),'gach-trang-600')
cut('n4.jpg',(118,0,118+333.4,327.5),'deck-go-nhua-300')
cut('n5.jpg',(4.8,120,379.3,704),'gach-trang-600x300')
cut('n7.jpg',(1,0,565,562),'gach-do-ha-long-300')
cut('n8.jpg',(97,497,97+8*100.75,1000.5),'kitkat-xanh-60x300')
