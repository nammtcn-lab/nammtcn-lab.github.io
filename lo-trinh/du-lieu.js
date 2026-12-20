/* Dữ liệu sơ đồ tư vấn học nghề. Sửa chữ ở đây.
   noidung['mang/viec']: hoc = Anh em cần học thêm, o = Anh em làm ở đâu để học, buoc = Các bước phát triển.
   bai: danh sách tên file bài viết (trong bai-viet/, bỏ .html). tam: true = chữ tạm, chờ Nam đọc lại. */
window.LO_TRINH = {
 "vai": [
  {
   "id": "sinh-vien",
   "ten": "Sinh viên",
   "muc": [
    "Năm 1–2",
    "Năm 3–4",
    "Mới ra trường",
    "Đi làm 1–2 năm"
   ]
  },
  {
   "id": "trai-nganh",
   "ten": "Trái ngành",
   "muc": [
    "Mới tìm hiểu",
    "Đang học thêm",
    "Đã làm 1–2 năm"
   ]
  },
  {
   "id": "tho",
   "ten": "Thợ",
   "muc": [
    "Học việc",
    "Thợ chính",
    "Thợ cả"
   ]
  },
  {
   "id": "sale",
   "ten": "Sale",
   "muc": [
    "Mới vào nghề",
    "Đã làm 1–3 năm",
    "Trưởng nhóm"
   ]
  },
  {
   "id": "thiet-ke",
   "ten": "Thiết kế",
   "muc": [
    "Mới vào nghề",
    "Đã làm 1–3 năm",
    "Trưởng nhóm"
   ]
  },
  {
   "id": "thi-cong",
   "ten": "Thi công",
   "muc": [
    "Mới vào nghề",
    "Đã làm 1–3 năm",
    "Chỉ huy trưởng"
   ]
  }
 ],
 "biet": [
  {
   "id": "ve-tay",
   "ten": "Vẽ tay"
  },
  {
   "id": "cad",
   "ten": "CAD"
  },
  {
   "id": "3d",
   "ten": "3D"
  },
  {
   "id": "sketchup",
   "ten": "SketchUp"
  },
  {
   "id": "ra-file",
   "ten": "Ra file"
  },
  {
   "id": "du-toan",
   "ten": "Dự toán"
  },
  {
   "id": "san-xuat",
   "ten": "Sản xuất"
  },
  {
   "id": "quan-ly",
   "ten": "Quản lý"
  }
 ],
 "mang": [
  {
   "id": "thiet-ke",
   "ten": "Thiết kế",
   "viec": [
    {
     "id": "concept",
     "ten": "Concept"
    },
    {
     "id": "dien-hoa",
     "ten": "Diễn họa 3D"
    },
    {
     "id": "trien-khai",
     "ten": "Triển khai 2D"
    },
    {
     "id": "ca-3",
     "ten": "Cả 3"
    }
   ]
  },
  {
   "id": "ky-thuat",
   "ten": "Kỹ thuật – xưởng",
   "viec": [
    {
     "id": "boc-tach",
     "ten": "Ra file sản xuất"
    },
    {
     "id": "ky-thuat-xuong",
     "ten": "Xưởng gỗ"
    },
    {
     "id": "lap-dat-hoan-thien",
     "ten": "Lắp hoàn thiện"
    },
    {
     "id": "quan-ly-xuong",
     "ten": "Quản lý xưởng"
    }
   ]
  },
  {
   "id": "thi-cong",
   "ten": "Thi công",
   "viec": [
    {
     "id": "lap-dat",
     "ten": "Lắp đặt"
    },
    {
     "id": "to-truong",
     "ten": "Tổ trưởng thợ"
    },
    {
     "id": "giam-sat",
     "ten": "Giám sát"
    },
    {
     "id": "nhan-khoan",
     "ten": "Nhận khoán"
    }
   ]
  },
  {
   "id": "du-toan",
   "ten": "Dự toán",
   "viec": [
    {
     "id": "boc-khoi-luong",
     "ten": "Bóc khối lượng"
    },
    {
     "id": "bao-gia",
     "ten": "Báo giá"
    },
    {
     "id": "kiem-soat-chi-phi",
     "ten": "Kiểm soát chi phí"
    }
   ]
  },
  {
   "id": "sale",
   "ten": "Sale – tư vấn",
   "viec": [
    {
     "id": "tu-van-showroom",
     "ten": "Tư vấn showroom"
    },
    {
     "id": "sale-du-an",
     "ten": "Sale dự án"
    },
    {
     "id": "truong-nhom-kinh-doanh",
     "ten": "Trưởng nhóm sale"
    }
   ]
  }
 ],
 "giup": {
  "_": [
   [
    "Tất cả bài viết",
    "../bai-viet/index.html"
   ]
  ],
  "thiet-ke": [
   [
    "Khoá Thiết kế nội thất căn hộ",
    "../khoa-hoc/nha-o.html"
   ]
  ],
  "ky-thuat": [
   [
    "Khoá Thiết kế đồ gỗ công nghiệp",
    "../khoa-hoc/do-go.html"
   ]
  ],
  "thi-cong": [
   [
    "Bài viết · Làm dự án thật",
    "../bai-viet/chu-de-lam-du-an-that.html"
   ]
  ],
  "du-toan": [
   [
    "Khoá Dự toán thi công nội thất",
    "../khoa-hoc/du-toan.html"
   ]
  ],
  "sale": [
   [
    "Khoá Tư vấn thiết kế cho sale",
    "../khoa-hoc/sale.html"
   ]
  ]
 },
 "noidung": {
  "thiet-ke/concept": {
   "tam": false,
   "hoc": [
    {
     "ten": "Phát triển ý tưởng",
     "mo": "thể hiện ý tưởng bằng tay; nâng cao diễn họa bằng 3D và công cụ render, hỗ trợ thêm bởi A.I",
     "bai": [
      "bat-chuoc",
      "do-thu-vien",
      "hoc-de-giai-quyet-van-de",
      "hoc-mot-cach-say-me",
      "re-di-dau",
      "thiet-ke-khong-chi-la-ve",
      "hoc-phan-mem",
      "hoc-tu-cuoc-thi",
      "hoc-tu-trien-lam",
      "hoc-ve-nang-khieu",
      "lo-trinh-tu-hoc-24-thang"
     ],
     "biet": "ve-tay"
    },
    {
     "ten": "Tính thực tiễn của thiết kế",
     "mo": "biết sâu thêm giải pháp thi công, vật liệu và phương pháp sản xuất để phương án khả thi hơn",
     "bai": [
      "ai-se-chi-cho-em",
      "co-nen-biet-ve-du-toan",
      "di-cong-trinh",
      "do-thu-vien",
      "do-tot",
      "dung-lam",
      "hoc-lam-du-toan",
      "tham-my-va-chi-phi",
      "hoc-tu-nguoi-tho",
      "hoc-tu-quan-sat",
      "hoc-tu-chuyen-gia",
      "hoc-tu-khach-hang",
      "gioi-han-nguoi-lam-noi-that",
      "cong-trinh-noi-that-can-ai"
     ]
    },
    {
     "ten": "Thuyết trình và bảo vệ phương án",
     "mo": "trình bày rõ ý đồ, giữ được phương án trước chủ đầu tư",
     "bai": [
      "dung-lam",
      "hoc-de-giai-quyet-van-de",
      "hoc-tu-cuoc-thi",
      "xay-dung-profile"
     ]
    }
   ],
   "o": [
    {
     "ten": "Công ty thiết kế – thi công trọn gói",
     "mo": "concept gặp ngay công trình thật",
     "bai": [
      "ai-se-chi-cho-em",
      "di-cong-trinh",
      "tai-sao-lam-tong-thau",
      "tron-goi-khong-phai-tu-lam-tat-ca",
      "mo-hinh-hoat-dong-nganh-noi-that",
      "hoc-viec",
      "di-lam-o-dau",
      "hoc-viec-tai-van-phong"
     ]
    },
    {
     "ten": "Studio thiết kế nhỏ",
     "mo": "được kèm sát, học gu",
     "bai": [
      "ai-se-chi-cho-em",
      "mo-hinh-hoat-dong-nganh-noi-that",
      "hoc-viec",
      "di-lam-o-dau",
      "hoc-viec-tai-van-phong"
     ]
    },
    {
     "ten": "Đi theo một kiến trúc sư",
     "mo": "chịu khó làm mọi việc được giao",
     "bai": [
      "ai-se-chi-cho-em",
      "tu-tao-duong-ray",
      "hoc-tu-chuyen-gia",
      "hoc-viec",
      "hoc-viec-tai-van-phong"
     ]
    }
   ],
   "buoc": [
    {
     "ten": "Phụ vẽ phương án theo trưởng nhóm",
     "bai": [
      "ai-se-chi-cho-em",
      "bat-chuoc",
      "ra-doi-nhu-to-giay-trang",
      "hoc-phan-mem",
      "hoc-viec",
      "lo-trinh-tu-hoc-24-thang",
      "buoi-ngoai-khoa-quan-ca-phe",
      "hoc-viec-tai-van-phong"
     ]
    },
    {
     "ten": "Tự làm phương án căn hộ, nhà phố, cafe, văn phòng…",
     "bai": [
      "bat-chuoc",
      "bo-tri-noi-that-nha-o",
      "hoc-de-giai-quyet-van-de",
      "lam-mat-bang",
      "tham-my-va-chi-phi",
      "lo-trinh-tu-hoc-24-thang",
      "buoi-ngoai-khoa-quan-ca-phe",
      "kiem-thu-nhap-khi-dang-hoc"
     ]
    },
    {
     "ten": "Chủ trì thiết kế, làm việc với chủ đầu tư",
     "bai": [
      "bao-gia-qua-nguoi-quen",
      "do-tot",
      "don-gia-thiet-ke-noi-that",
      "dung-lam",
      "hoc-de-giai-quyet-van-de",
      "ra-doi-nhu-to-giay-trang",
      "tham-my-va-chi-phi",
      "lam-rieng-kiem-duoc-bao-nhieu",
      "loi-nhuan-lam-thiet-ke",
      "cam-ket-tang-cung-cong-suc",
      "mieng-moi-de-dang",
      "hoc-tu-khach-hang",
      "theo-duoi-dam-me",
      "gioi-han-nguoi-lam-noi-that"
     ]
    },
    {
     "ten": "Trưởng nhóm thiết kế, hoặc mở studio",
     "bai": [
      "don-gia-thiet-ke-noi-that",
      "tu-tao-duong-ray",
      "khong-con-truc-tiep-ve",
      "lam-rieng-kiem-duoc-bao-nhieu",
      "mo-hinh-hoat-dong-nganh-noi-that",
      "lap-cong-ty-chung-chi-phi-hang-thang",
      "lam-kinh-doanh-cai-gia-lam-chu",
      "checklist-co-nen-lap-cong-ty"
     ]
    }
   ]
  },
  "thiet-ke/dien-hoa": {
   "tam": false,
   "hoc": [
    {
     "ten": "Ánh sáng và vật liệu khi render",
     "mo": "chỉnh đèn, vật liệu cho ảnh giống thật, không bóng nhựa",
     "bai": [
      "hoc-phan-mem",
      "lo-trinh-tu-hoc-24-thang"
     ],
     "biet": "3d"
    },
    {
     "ten": "Chọn góc camera",
     "mo": "góc nào bán được phương án, góc nào lộ lỗi bố trí",
     "bai": [],
     "biet": "3d"
    },
    {
     "ten": "Đọc bản vẽ để dựng đúng",
     "mo": "dựng theo kích thước thật, không dựng cho đẹp mắt",
     "bai": [
      "bat-chuoc",
      "do-thu-vien",
      "hoc-mot-cach-say-me",
      "thiet-ke-khong-chi-la-ve",
      "hoc-phan-mem",
      "hoc-viec",
      "lo-trinh-tu-hoc-24-thang",
      "kiem-thu-nhap-khi-dang-hoc",
      "cong-trinh-noi-that-can-ai"
     ]
    }
   ],
   "o": [
    {
     "ten": "Studio chuyên diễn họa",
     "mo": "làm nhiều ảnh, lên tay nhanh",
     "bai": []
    },
    {
     "ten": "Công ty thiết kế – thi công trọn gói",
     "mo": "dựng đúng cái sẽ thi công",
     "bai": [
      "mo-hinh-hoat-dong-nganh-noi-that",
      "di-lam-o-dau"
     ]
    },
    {
     "ten": "Nhận việc tự do",
     "mo": "cần có hồ sơ ảnh trước",
     "bai": [
      "re-di-dau",
      "lam-rieng-kiem-duoc-bao-nhieu",
      "kiem-thu-nhap-khi-dang-hoc"
     ]
    }
   ],
   "buoc": [
    {
     "ten": "Dựng hình theo file có sẵn",
     "bai": [
      "bat-chuoc",
      "do-thu-vien",
      "hoc-mot-cach-say-me",
      "hoc-phan-mem",
      "hoc-viec",
      "lo-trinh-tu-hoc-24-thang",
      "kiem-thu-nhap-khi-dang-hoc"
     ]
    },
    {
     "ten": "Render trọn một căn hộ",
     "bai": [
      "hoc-mot-cach-say-me",
      "hoc-phan-mem",
      "kiem-thu-nhap-khi-dang-hoc"
     ]
    },
    {
     "ten": "Diễn họa chính, chỉnh theo ý chủ nhà",
     "bai": [
      "hoc-de-giai-quyet-van-de",
      "re-di-dau",
      "khong-lam-nua-khong-lam-duoc",
      "khong-con-truc-tiep-ve"
     ]
    },
    {
     "ten": "Trưởng nhóm 3D, hoặc nhận việc riêng",
     "bai": [
      "re-di-dau",
      "tu-tao-duong-ray",
      "cong-cu-thanh-gioi-han",
      "khong-lam-nua-khong-lam-duoc",
      "khong-con-truc-tiep-ve",
      "lam-rieng-kiem-duoc-bao-nhieu"
     ]
    }
   ]
  },
  "thiet-ke/trien-khai": {
   "tam": false,
   "hoc": [
    {
     "ten": "Cấu tạo đồ gỗ, quy cách ván",
     "mo": "biết ván dày bao nhiêu, ghép thế nào thợ mới làm được",
     "bai": [
      "ai-se-chi-cho-em",
      "di-cong-trinh",
      "hoc-tu-nguoi-tho",
      "hoc-tu-chuyen-gia",
      "thi-cong-khong-can-xuong",
      "cong-trinh-noi-that-can-ai"
     ],
     "biet": "san-xuat"
    },
    {
     "ten": "Bản vẽ thi công nội thất",
     "mo": "mặt bằng, mặt đứng, chi tiết để thợ đọc là làm",
     "bai": [
      "bat-chuoc",
      "thiet-ke-khong-chi-la-ve",
      "hoc-phan-mem",
      "hoc-viec",
      "lo-trinh-tu-hoc-24-thang",
      "kiem-thu-nhap-khi-dang-hoc"
     ],
     "biet": "cad"
    },
    {
     "ten": "Trần, sàn, điện nước",
     "mo": "phối hợp hạ tầng để đồ gỗ không vướng",
     "bai": [
      "di-cong-trinh",
      "gioi-han-nguoi-lam-noi-that",
      "lo-trinh-tu-hoc-24-thang",
      "cong-trinh-noi-that-can-ai"
     ]
    }
   ],
   "o": [
    {
     "ten": "Công ty thiết kế – thi công có xưởng",
     "mo": "bản vẽ đi thẳng xuống xưởng",
     "bai": [
      "mo-hinh-hoat-dong-nganh-noi-that",
      "di-lam-o-dau",
      "thi-cong-khong-can-xuong"
     ]
    },
    {
     "ten": "Phòng kỹ thuật xưởng gỗ",
     "mo": "học quy cách sản xuất thật",
     "bai": [
      "hoc-tu-nguoi-tho",
      "thi-cong-khong-can-xuong"
     ]
    },
    {
     "ten": "Văn phòng thiết kế lớn",
     "mo": "hồ sơ có quy chuẩn bài bản",
     "bai": [
      "di-lam-o-dau"
     ]
    }
   ],
   "buoc": [
    {
     "ten": "Vẽ lại theo mẫu hồ sơ có sẵn",
     "bai": [
      "bat-chuoc",
      "hoc-phan-mem",
      "hoc-viec",
      "lo-trinh-tu-hoc-24-thang",
      "kiem-thu-nhap-khi-dang-hoc"
     ]
    },
    {
     "ten": "Tự triển khai trọn một căn hộ",
     "bai": [
      "hoc-phan-mem",
      "lo-trinh-tu-hoc-24-thang",
      "kiem-thu-nhap-khi-dang-hoc"
     ]
    },
    {
     "ten": "Kiểm hồ sơ, đi công trình đối chiếu",
     "bai": [
      "ai-se-chi-cho-em",
      "di-cong-trinh",
      "dung-lam",
      "hoc-tu-nguoi-tho",
      "gioi-han-nguoi-lam-noi-that",
      "qlda-giai-doan"
     ]
    },
    {
     "ten": "Trưởng nhóm kỹ thuật",
     "bai": [
      "khong-lam-nua-khong-lam-duoc",
      "khong-con-truc-tiep-ve"
     ]
    }
   ]
  },
  "thiet-ke/ca-3": {
   "tam": false,
   "hoc": [
    {
     "ten": "Bố trí mặt bằng nhà ở",
     "mo": "sắp công năng hợp lý trước khi nghĩ tới vẻ ngoài",
     "bai": [
      "bat-chuoc",
      "bo-tri-noi-that-nha-o",
      "lam-mat-bang",
      "lo-trinh-tu-hoc-24-thang",
      "buoi-ngoai-khoa-quan-ca-phe"
     ]
    },
    {
     "ten": "Cấu tạo đồ gỗ và vật liệu",
     "mo": "biết vật liệu nào hợp chỗ nào, giá ra sao",
     "bai": [
      "ai-se-chi-cho-em",
      "di-cong-trinh",
      "do-thu-vien",
      "do-tot",
      "hoc-tu-nguoi-tho",
      "hoc-tu-quan-sat",
      "hoc-tu-chuyen-gia",
      "gioi-han-nguoi-lam-noi-that",
      "cong-trinh-noi-that-can-ai"
     ],
     "biet": "san-xuat"
    },
    {
     "ten": "Làm việc với chủ nhà và thợ",
     "mo": "nghe khách, giao việc rõ, xử lý phát sinh",
     "bai": [
      "bao-gia-qua-nguoi-quen",
      "di-cong-trinh",
      "do-tot",
      "don-gia-thiet-ke-noi-that",
      "dung-lam",
      "hoc-de-giai-quyet-van-de",
      "ra-doi-nhu-to-giay-trang",
      "tham-my-va-chi-phi",
      "di-cung-thau-phu",
      "cam-ket-tang-cung-cong-suc",
      "mieng-moi-de-dang",
      "uy-tin-khong-chuyen-nhuong",
      "hoc-tu-nguoi-tho",
      "hoc-tu-khach-hang",
      "theo-duoi-dam-me",
      "giao-viec-nha-thau"
     ]
    }
   ],
   "o": [
    {
     "ten": "Công ty nhỏ làm trọn gói",
     "mo": "một người theo từ đầu tới cuối",
     "bai": [
      "tai-sao-lam-tong-thau",
      "tron-goi-khong-phai-tu-lam-tat-ca",
      "cai-gia-cua-lam-tong-thau",
      "di-cung-thau-phu",
      "mo-hinh-hoat-dong-nganh-noi-that",
      "di-lam-o-dau",
      "thi-cong-khong-can-xuong",
      "ai-la-nguoi-qlda"
     ]
    },
    {
     "ten": "Studio thiết kế nhỏ",
     "mo": "được kèm sát, học gu",
     "bai": [
      "mo-hinh-hoat-dong-nganh-noi-that",
      "hoc-viec",
      "di-lam-o-dau"
     ]
    },
    {
     "ten": "Tự nhận việc nhỏ",
     "mo": "cải tạo một phòng, một căn hộ",
     "bai": [
      "bao-gia-qua-nguoi-quen",
      "don-gia-thiet-ke-noi-that",
      "lam-rieng-kiem-duoc-bao-nhieu",
      "xay-dung-profile",
      "lam-kinh-doanh-cai-gia-lam-chu",
      "lo-trinh-tu-hoc-24-thang",
      "buoi-ngoai-khoa-quan-ca-phe",
      "kiem-thu-nhap-khi-dang-hoc",
      "von-khoi-nghiep-chi-phi-luong"
     ]
    }
   ],
   "buoc": [
    {
     "ten": "Làm trọn một phòng",
     "bai": [
      "bat-chuoc",
      "bo-tri-noi-that-nha-o",
      "lam-mat-bang",
      "lo-trinh-tu-hoc-24-thang",
      "buoi-ngoai-khoa-quan-ca-phe",
      "kiem-thu-nhap-khi-dang-hoc"
     ]
    },
    {
     "ten": "Trọn một căn hộ, từ ý tưởng tới hồ sơ",
     "bai": [
      "bo-tri-noi-that-nha-o",
      "co-nen-biet-ve-du-toan",
      "lam-mat-bang",
      "hoc-phan-mem",
      "lo-trinh-tu-hoc-24-thang"
     ]
    },
    {
     "ten": "Theo công trình tới lúc bàn giao",
     "bai": [
      "ai-se-chi-cho-em",
      "di-cong-trinh",
      "dung-lam",
      "hoc-tu-nguoi-tho",
      "cong-trinh-noi-that-can-ai",
      "ai-la-nguoi-qlda",
      "qlda-giai-doan",
      "giao-viec-nha-thau"
     ]
    },
    {
     "ten": "Chủ trì dự án, hoặc mở văn phòng",
     "bai": [
      "bao-gia-qua-nguoi-quen",
      "don-gia-thiet-ke-noi-that",
      "ke-hoach-phat-trien-ca-nhan",
      "tu-tao-duong-ray",
      "lam-rieng-kiem-duoc-bao-nhieu",
      "loi-nhuan-lam-thiet-ke",
      "tai-sao-lam-tong-thau",
      "tron-goi-khong-phai-tu-lam-tat-ca",
      "cai-gia-cua-lam-tong-thau",
      "mo-hinh-hoat-dong-nganh-noi-that",
      "mieng-moi-de-dang",
      "co-nen-lam-b-phay",
      "ky-nho-hop-dong",
      "uy-tin-khong-chuyen-nhuong",
      "phi-gioi-thieu-phi-boi-tron",
      "khach-di-thang-toi-thau-phu",
      "chi-cho-nhan-su-khong-chi-co-luong",
      "lap-cong-ty-chung-chi-phi-hang-thang",
      "lam-kinh-doanh-cai-gia-lam-chu",
      "checklist-co-nen-lap-cong-ty",
      "von-khoi-nghiep-chi-phi-luong"
     ]
    }
   ]
  },
  "ky-thuat/boc-tach": {
   "tam": true,
   "hoc": [
    {
     "ten": "Bóc tách vật tư từ bản vẽ",
     "mo": "đọc bản vẽ ra từng tấm ván, phụ kiện",
     "bai": [
      "hoc-phan-mem",
      "cong-trinh-noi-that-can-ai"
     ],
     "biet": "ra-file"
    },
    {
     "ten": "Ra file CNC, tối ưu cắt ván",
     "mo": "sắp tấm cho ít hao, máy chạy trơn",
     "bai": [
      "hoc-tu-nguoi-tho"
     ],
     "biet": "ra-file"
    },
    {
     "ten": "Quy cách ván, cạnh, phụ kiện",
     "mo": "biết loại nào dùng chỗ nào, giá ra sao",
     "bai": [
      "do-tot",
      "hoc-tu-chuyen-gia"
     ],
     "biet": "san-xuat"
    }
   ],
   "o": [
    {
     "ten": "Phòng kỹ thuật xưởng gỗ",
     "mo": "ngồi cạnh thợ, thấy file thành sản phẩm",
     "bai": [
      "hoc-tu-nguoi-tho",
      "di-lam-o-dau"
     ]
    },
    {
     "ten": "Xưởng sản xuất đồ gỗ công nghiệp",
     "mo": "học quy trình ra file hàng loạt",
     "bai": [
      "thi-cong-khong-can-xuong"
     ]
    },
    {
     "ten": "Công ty thiết kế – thi công có xưởng",
     "mo": "bản vẽ và xưởng cùng một nhà",
     "bai": [
      "mo-hinh-hoat-dong-nganh-noi-that",
      "di-lam-o-dau"
     ]
    }
   ],
   "buoc": [
    {
     "ten": "Bóc tách theo bản vẽ có sẵn",
     "bai": [
      "hoc-viec",
      "hoc-tu-nguoi-tho"
     ]
    },
    {
     "ten": "Ra file trọn một căn hộ",
     "bai": [
      "hoc-phan-mem",
      "kiem-thu-nhap-khi-dang-hoc"
     ]
    },
    {
     "ten": "Kiểm file, sửa lỗi cùng thợ xưởng",
     "bai": [
      "hoc-tu-nguoi-tho",
      "di-cong-trinh"
     ]
    },
    {
     "ten": "Trưởng nhóm kỹ thuật, hoặc làm riêng",
     "bai": [
      "khong-con-truc-tiep-ve",
      "khong-lam-nua-khong-lam-duoc"
     ]
    }
   ]
  },
  "ky-thuat/ky-thuat-xuong": {
   "tam": true,
   "hoc": [
    {
     "ten": "Kỹ thuật ván, ghép mộng, liên kết",
     "mo": "biết mối nối nào chịu lực, mối nào chỉ để đẹp",
     "bai": [
      "hoc-tu-nguoi-tho",
      "do-tot"
     ],
     "biet": "san-xuat"
    },
    {
     "ten": "Quy trình sản xuất trong xưởng",
     "mo": "từ ván nguyên tấm tới sản phẩm sơn xong",
     "bai": [
      "thi-cong-khong-can-xuong",
      "cong-trinh-noi-that-can-ai"
     ],
     "biet": "san-xuat"
    },
    {
     "ten": "Đọc bản vẽ triển khai",
     "mo": "hiểu ý thiết kế để hỏi lại đúng chỗ",
     "bai": [
      "hoc-viec",
      "hoc-tu-chuyen-gia"
     ],
     "biet": "cad"
    }
   ],
   "o": [
    {
     "ten": "Xưởng gỗ có phòng kỹ thuật",
     "mo": "có người chỉ lỗi bản vẽ cho mình",
     "bai": [
      "hoc-tu-nguoi-tho",
      "di-lam-o-dau"
     ]
    },
    {
     "ten": "Xưởng nhận gia công",
     "mo": "thấy nhiều kiểu đồ, nhiều kiểu sai",
     "bai": [
      "hoc-tu-quan-sat",
      "di-cung-thau-phu"
     ]
    },
    {
     "ten": "Đi theo thợ cả trong xưởng",
     "mo": "học tay nghề và cách xử lý sự cố",
     "bai": [
      "ai-se-chi-cho-em",
      "hoc-tu-nguoi-tho"
     ]
    }
   ],
   "buoc": [
    {
     "ten": "Phụ việc ở xưởng, học quy trình",
     "bai": [
      "ai-se-chi-cho-em",
      "hoc-viec"
     ]
    },
    {
     "ten": "Tự đọc và sửa bản vẽ xưởng",
     "bai": [
      "hoc-tu-nguoi-tho"
     ]
    },
    {
     "ten": "Phụ trách một đơn hàng trọn gói",
     "bai": [
      "cong-trinh-noi-that-can-ai",
      "giao-viec-nha-thau"
     ]
    },
    {
     "ten": "Trưởng bộ phận kỹ thuật",
     "bai": [
      "khong-con-truc-tiep-ve",
      "gioi-han-nguoi-lam-noi-that"
     ]
    }
   ]
  },
  "ky-thuat/lap-dat-hoan-thien": {
   "tam": true,
   "hoc": [
    {
     "ten": "Lắp đồ gỗ đúng bản vẽ",
     "mo": "đo, cân, bắt vít sao cho khít và đều",
     "bai": [
      "hoc-tu-nguoi-tho",
      "di-cong-trinh"
     ],
     "biet": "san-xuat"
    },
    {
     "ten": "Xử lý sai số hiện trường",
     "mo": "tường lệch, sàn dốc thì chỉnh thế nào",
     "bai": [
      "di-cong-trinh",
      "hoc-tu-quan-sat"
     ]
    },
    {
     "ten": "Hoàn thiện, nghiệm thu, bàn giao",
     "mo": "kiểm từng chi tiết trước khi chủ nhà kiểm",
     "bai": [
      "qlda-giai-doan",
      "dung-lam"
     ]
    }
   ],
   "o": [
    {
     "ten": "Đội lắp đặt của xưởng",
     "mo": "lắp nhiều công trình, quen đủ loại tường",
     "bai": [
      "hoc-tu-nguoi-tho",
      "ai-se-chi-cho-em"
     ]
    },
    {
     "ten": "Công ty thi công nội thất",
     "mo": "học cách phối hợp với các đội khác",
     "bai": [
      "thi-cong-khong-can-xuong",
      "di-lam-o-dau"
     ]
    },
    {
     "ten": "Đi theo một tổ trưởng lắp đặt",
     "mo": "nhìn cách người có nghề xử lý",
     "bai": [
      "hoc-viec",
      "ai-se-chi-cho-em"
     ]
    }
   ],
   "buoc": [
    {
     "ten": "Phụ lắp theo đội",
     "bai": [
      "ai-se-chi-cho-em",
      "hoc-viec"
     ]
    },
    {
     "ten": "Tự lắp trọn một hạng mục",
     "bai": [
      "hoc-tu-nguoi-tho"
     ]
    },
    {
     "ten": "Chỉ đạo một công trình lắp đặt",
     "bai": [
      "di-cong-trinh",
      "giao-viec-nha-thau"
     ]
    },
    {
     "ten": "Tổ trưởng hoặc nhận lắp khoán",
     "bai": [
      "qlda-giai-doan",
      "di-cung-thau-phu"
     ]
    }
   ]
  },
  "ky-thuat/quan-ly-xuong": {
   "tam": true,
   "hoc": [
    {
     "ten": "Lên kế hoạch sản xuất",
     "mo": "xếp đơn, xếp máy, xếp người cho kịp hẹn",
     "bai": [
      "cong-trinh-noi-that-can-ai",
      "qlda-giai-doan"
     ],
     "biet": "quan-ly"
    },
    {
     "ten": "Quản lý vật tư và hao hụt",
     "mo": "biết kho còn gì, đơn nào hao nhiều",
     "bai": [
      "do-tot",
      "tham-my-va-chi-phi"
     ],
     "biet": "quan-ly"
    },
    {
     "ten": "Quản lý thợ và chi phí xưởng",
     "mo": "chia việc, trả công, giữ được người giỏi",
     "bai": [
      "chi-cho-nhan-su-khong-chi-co-luong",
      "von-khoi-nghiep-chi-phi-luong"
     ],
     "biet": "quan-ly"
    }
   ],
   "o": [
    {
     "ten": "Xưởng vừa, nhiều đơn cùng lúc",
     "mo": "thấy hết vòng từ nhận đơn tới giao hàng",
     "bai": [
      "hoc-tu-nguoi-tho",
      "thi-cong-khong-can-xuong"
     ]
    },
    {
     "ten": "Công ty có xưởng riêng",
     "mo": "làm việc với cả thiết kế và công trình",
     "bai": [
      "mo-hinh-hoat-dong-nganh-noi-that",
      "di-lam-o-dau"
     ]
    },
    {
     "ten": "Đi theo một quản đốc",
     "mo": "học cách điều thợ, xử lý đơn gấp",
     "bai": [
      "ai-se-chi-cho-em",
      "hoc-viec"
     ]
    }
   ],
   "buoc": [
    {
     "ten": "Phụ quản đốc, theo dõi tiến độ",
     "bai": [
      "ai-se-chi-cho-em"
     ]
    },
    {
     "ten": "Phụ trách một dây chuyền",
     "bai": [
      "hoc-tu-nguoi-tho"
     ]
    },
    {
     "ten": "Quản đốc cả xưởng",
     "bai": [
      "cong-trinh-noi-that-can-ai",
      "chi-cho-nhan-su-khong-chi-co-luong"
     ]
    },
    {
     "ten": "Giám đốc sản xuất, hoặc chủ xưởng",
     "bai": [
      "cai-gia-cua-lam-tong-thau",
      "von-khoi-nghiep-chi-phi-luong",
      "lam-kinh-doanh-cai-gia-lam-chu"
     ]
    }
   ]
  },
  "thi-cong/lap-dat": {
   "tam": true,
   "hoc": [
    {
     "ten": "Đọc bản vẽ, đo đạc hiện trường",
     "mo": "ra đúng vị trí trước khi khoan, bắt vít",
     "bai": [
      "di-cong-trinh",
      "hoc-tu-nguoi-tho"
     ],
     "biet": "cad"
    },
    {
     "ten": "Lắp đặt đồ gỗ, trần, sàn",
     "mo": "kỹ thuật lắp cho phẳng, khít, bền",
     "bai": [
      "hoc-tu-nguoi-tho",
      "ai-se-chi-cho-em"
     ]
    },
    {
     "ten": "Giữ sạch, giữ an toàn công trình",
     "mo": "bảo vệ đồ đã lắp, không làm hỏng hạng mục khác",
     "bai": [
      "di-cong-trinh"
     ]
    }
   ],
   "o": [
    {
     "ten": "Đội lắp đặt của xưởng",
     "mo": "lắp nhiều công trình, quen đủ loại tường",
     "bai": [
      "hoc-tu-nguoi-tho",
      "ai-se-chi-cho-em"
     ]
    },
    {
     "ten": "Nhà thầu thi công nội thất",
     "mo": "làm việc theo quy trình có người kiểm",
     "bai": [
      "thi-cong-khong-can-xuong",
      "di-lam-o-dau"
     ]
    },
    {
     "ten": "Đi theo một thợ cả",
     "mo": "nhìn cách người có nghề xử lý",
     "bai": [
      "hoc-viec",
      "ai-se-chi-cho-em"
     ]
    }
   ],
   "buoc": [
    {
     "ten": "Phụ thợ chính, học việc",
     "bai": [
      "ai-se-chi-cho-em",
      "hoc-viec"
     ]
    },
    {
     "ten": "Tự lắp trọn một hạng mục",
     "bai": [
      "hoc-tu-nguoi-tho"
     ]
    },
    {
     "ten": "Thợ chính, đứng một vị trí",
     "bai": [
      "di-cong-trinh"
     ]
    },
    {
     "ten": "Tổ trưởng, hoặc nhận khoán",
     "bai": [
      "khach-di-thang-toi-thau-phu",
      "di-cung-thau-phu"
     ]
    }
   ]
  },
  "thi-cong/to-truong": {
   "tam": true,
   "hoc": [
    {
     "ten": "Chia việc cho tổ thợ",
     "mo": "ai làm gì, làm xong lúc nào cho rõ",
     "bai": [
      "giao-viec-nha-thau",
      "qlda-giai-doan"
     ]
    },
    {
     "ten": "Đọc hồ sơ và kiểm chất lượng",
     "mo": "thợ làm có đúng bản vẽ không, tự soi trước",
     "bai": [
      "di-cong-trinh",
      "cong-trinh-noi-that-can-ai"
     ]
    },
    {
     "ten": "Báo cáo với giám sát và chủ nhà",
     "mo": "báo sớm, báo thật, nói rõ chỗ nào phát sinh",
     "bai": [
      "dung-lam",
      "cam-ket-tang-cung-cong-suc"
     ]
    }
   ],
   "o": [
    {
     "ten": "Công ty thi công nội thất",
     "mo": "học cách chia đội, theo tiến độ",
     "bai": [
      "thi-cong-khong-can-xuong",
      "di-lam-o-dau"
     ]
    },
    {
     "ten": "Đi theo một tổ trưởng giỏi",
     "mo": "xem cách người ta giữ thợ và giữ chất lượng",
     "bai": [
      "hoc-tu-nguoi-tho",
      "ai-se-chi-cho-em"
     ]
    },
    {
     "ten": "Công ty thiết kế – thi công trọn gói",
     "mo": "làm chung với cả thiết kế, giám sát",
     "bai": [
      "tron-goi-khong-phai-tu-lam-tat-ca",
      "mo-hinh-hoat-dong-nganh-noi-that"
     ]
    }
   ],
   "buoc": [
    {
     "ten": "Thợ chính, dẫn thêm một hai người",
     "bai": [
      "hoc-viec"
     ]
    },
    {
     "ten": "Tổ trưởng một tổ nhỏ",
     "bai": [
      "giao-viec-nha-thau"
     ]
    },
    {
     "ten": "Tổ trưởng nhiều hạng mục",
     "bai": [
      "qlda-giai-doan",
      "di-cung-thau-phu"
     ]
    },
    {
     "ten": "Giám sát, hoặc nhận khoán",
     "bai": [
      "ai-la-nguoi-qlda",
      "khach-di-thang-toi-thau-phu"
     ]
    }
   ]
  },
  "thi-cong/giam-sat": {
   "tam": false,
   "hoc": [
    {
     "ten": "Đọc hồ sơ thiết kế, bản vẽ kỹ thuật",
     "mo": "đối chiếu bản vẽ với hiện trường",
     "bai": [
      "di-cong-trinh",
      "cong-trinh-noi-that-can-ai",
      "hoc-tu-nguoi-tho",
      "gioi-han-nguoi-lam-noi-that"
     ]
    },
    {
     "ten": "Tiến độ và trình tự thi công",
     "mo": "hạng mục nào trước, phối hợp các đội",
     "bai": [
      "qlda-giai-doan",
      "giao-viec-nha-thau",
      "di-cong-trinh"
     ]
    },
    {
     "ten": "Làm việc với chủ nhà và thiết kế",
     "mo": "báo cáo, xử lý phát sinh",
     "bai": [
      "dung-lam",
      "hoc-tu-khach-hang",
      "cam-ket-tang-cung-cong-suc"
     ]
    }
   ],
   "o": [
    {
     "ten": "Công ty thiết kế – thi công trọn gói",
     "mo": "theo nhiều công trình cùng lúc",
     "bai": [
      "di-lam-o-dau",
      "tron-goi-khong-phai-tu-lam-tat-ca",
      "mo-hinh-hoat-dong-nganh-noi-that"
     ]
    },
    {
     "ten": "Nhà thầu thi công nội thất",
     "mo": "học quy trình từ đội lớn",
     "bai": [
      "thi-cong-khong-can-xuong",
      "di-cung-thau-phu"
     ]
    },
    {
     "ten": "Theo một chỉ huy trưởng",
     "mo": "phụ việc, học cách điều hành",
     "bai": [
      "ai-se-chi-cho-em",
      "hoc-viec"
     ]
    }
   ],
   "buoc": [
    {
     "ten": "Phụ giám sát, theo một công trình",
     "bai": [
      "di-cong-trinh",
      "ai-se-chi-cho-em"
     ]
    },
    {
     "ten": "Giám sát chính căn hộ, nhà phố",
     "bai": [
      "qlda-giai-doan",
      "hoc-tu-nguoi-tho",
      "giao-viec-nha-thau"
     ]
    },
    {
     "ten": "Giám sát nhiều công trình cùng lúc",
     "bai": [
      "ai-la-nguoi-qlda",
      "qlda-giai-doan"
     ]
    },
    {
     "ten": "Chỉ huy trưởng, hoặc quản lý dự án",
     "bai": [
      "ai-la-nguoi-qlda",
      "giao-viec-nha-thau",
      "cai-gia-cua-lam-tong-thau",
      "di-cung-thau-phu"
     ]
    }
   ]
  },
  "thi-cong/nhan-khoan": {
   "tam": true,
   "hoc": [
    {
     "ten": "Tính công, tính vật tư để nhận giá",
     "mo": "nhận khoán mà tính thiếu là lỗ ngay",
     "bai": [
      "co-nen-biet-ve-du-toan",
      "hoc-lam-du-toan"
     ],
     "biet": "du-toan"
    },
    {
     "ten": "Đọc hồ sơ, hiểu phạm vi nhận",
     "mo": "nhận gì, không nhận gì, ghi rõ ngay từ đầu",
     "bai": [
      "dung-lam",
      "cam-ket-tang-cung-cong-suc",
      "ky-nho-hop-dong"
     ]
    },
    {
     "ten": "Quản lý đội thợ và dòng tiền",
     "mo": "trả công đúng hẹn, giữ được thợ giỏi",
     "bai": [
      "chi-cho-nhan-su-khong-chi-co-luong",
      "von-khoi-nghiep-chi-phi-luong"
     ],
     "biet": "quan-ly"
    }
   ],
   "o": [
    {
     "ten": "Làm khoán cho công ty thiết kế – thi công",
     "mo": "có việc đều, học cách nghiệm thu",
     "bai": [
      "di-cung-thau-phu",
      "thi-cong-khong-can-xuong"
     ]
    },
    {
     "ten": "Làm khoán cho xưởng",
     "mo": "nhận lắp đặt, hoàn thiện theo đơn",
     "bai": [
      "hoc-tu-nguoi-tho"
     ]
    },
    {
     "ten": "Nhận trực tiếp công trình nhỏ",
     "mo": "tự tìm khách, tự chịu rủi ro",
     "bai": [
      "bao-gia-qua-nguoi-quen",
      "khach-di-thang-toi-thau-phu",
      "uy-tin-khong-chuyen-nhuong"
     ]
    }
   ],
   "buoc": [
    {
     "ten": "Nhận khoán một hạng mục nhỏ",
     "bai": [
      "hoc-viec"
     ]
    },
    {
     "ten": "Nhận khoán trọn một công trình",
     "bai": [
      "giao-viec-nha-thau",
      "cam-ket-tang-cung-cong-suc"
     ]
    },
    {
     "ten": "Dẫn đội thợ ổn định",
     "bai": [
      "di-cung-thau-phu",
      "chi-cho-nhan-su-khong-chi-co-luong"
     ]
    },
    {
     "ten": "Mở đội thầu, hoặc lên chỉ huy trưởng",
     "bai": [
      "co-nen-lam-b-phay",
      "von-khoi-nghiep-chi-phi-luong",
      "cai-gia-cua-lam-tong-thau"
     ]
    }
   ]
  },
  "du-toan/boc-khoi-luong": {
   "tam": true,
   "hoc": [
    {
     "ten": "Đọc bản vẽ để bóc khối lượng",
     "mo": "từ mặt bằng, mặt đứng ra từng đầu việc",
     "bai": [
      "hoc-lam-du-toan",
      "co-nen-biet-ve-du-toan"
     ],
     "biet": "du-toan"
    },
    {
     "ten": "Vật liệu và quy cách thi công",
     "mo": "biết ván, sơn, gạch loại nào, giá bao nhiêu",
     "bai": [
      "do-tot",
      "hoc-tu-nguoi-tho"
     ],
     "biet": "san-xuat"
    },
    {
     "ten": "Dùng Excel và phần mềm bóc tách",
     "mo": "làm bảng gọn, sửa nhanh khi thiết kế đổi",
     "bai": [
      "hoc-phan-mem"
     ],
     "biet": "du-toan"
    }
   ],
   "o": [
    {
     "ten": "Phòng dự toán công ty nội thất",
     "mo": "được dạy bảng giá, định mức thật",
     "bai": [
      "hoc-lam-du-toan",
      "di-lam-o-dau"
     ]
    },
    {
     "ten": "Công ty thiết kế – thi công trọn gói",
     "mo": "bóc xong là thấy công trình thành hình",
     "bai": [
      "mo-hinh-hoat-dong-nganh-noi-that",
      "tron-goi-khong-phai-tu-lam-tat-ca"
     ]
    },
    {
     "ten": "Nhận bóc khối lượng tự do",
     "mo": "cần vài bộ mẫu để khách tin",
     "bai": [
      "kiem-thu-nhap-khi-dang-hoc",
      "xay-dung-profile"
     ]
    }
   ],
   "buoc": [
    {
     "ten": "Bóc theo bản mẫu có sẵn",
     "bai": [
      "hoc-lam-du-toan",
      "hoc-viec"
     ]
    },
    {
     "ten": "Tự bóc trọn một căn hộ",
     "bai": [
      "hoc-lam-du-toan"
     ]
    },
    {
     "ten": "Đối chiếu khối lượng với công trình",
     "bai": [
      "di-cong-trinh",
      "co-nen-biet-ve-du-toan"
     ]
    },
    {
     "ten": "Trưởng nhóm dự toán",
     "bai": [
      "khong-con-truc-tiep-ve",
      "khong-lam-nua-khong-lam-duoc"
     ]
    }
   ]
  },
  "du-toan/bao-gia": {
   "tam": true,
   "hoc": [
    {
     "ten": "Lập báo giá cho khách",
     "mo": "hạng mục rõ, giá rõ, khách đọc là hiểu",
     "bai": [
      "hoc-lam-du-toan",
      "don-gia-thiet-ke-noi-that"
     ],
     "biet": "du-toan"
    },
    {
     "ten": "Đưa nhiều phương án giá",
     "mo": "khách chọn được mức hợp hầu bao",
     "bai": [
      "hoc-lam-du-toan",
      "dung-lam",
      "tham-my-va-chi-phi"
     ]
    },
    {
     "ten": "Giải thích giá và giữ giá",
     "mo": "nói được vì sao đắt, vì sao rẻ",
     "bai": [
      "do-tot",
      "mieng-moi-de-dang",
      "bao-gia-qua-nguoi-quen"
     ]
    }
   ],
   "o": [
    {
     "ten": "Công ty thi công nội thất",
     "mo": "báo giá gần với giá thật làm ra",
     "bai": [
      "di-lam-o-dau",
      "thi-cong-khong-can-xuong"
     ]
    },
    {
     "ten": "Công ty thiết kế – thi công trọn gói",
     "mo": "báo giá gắn với thiết kế, dễ chốt hơn",
     "bai": [
      "tron-goi-khong-phai-tu-lam-tat-ca",
      "tai-sao-lam-tong-thau"
     ]
    },
    {
     "ten": "Đi theo người làm báo giá lâu năm",
     "mo": "học cách đọc khách, đọc hồ sơ",
     "bai": [
      "hoc-viec",
      "ai-se-chi-cho-em"
     ]
    }
   ],
   "buoc": [
    {
     "ten": "Phụ lập bảng báo giá",
     "bai": [
      "hoc-viec"
     ]
    },
    {
     "ten": "Tự báo giá công trình nhỏ",
     "bai": [
      "hoc-lam-du-toan"
     ]
    },
    {
     "ten": "Báo giá dự án lớn",
     "bai": [
      "bao-gia-qua-nguoi-quen",
      "cam-ket-tang-cung-cong-suc"
     ]
    },
    {
     "ten": "Trưởng phòng dự toán – báo giá",
     "bai": [
      "loi-nhuan-lam-thiet-ke",
      "cai-gia-cua-lam-tong-thau"
     ]
    }
   ]
  },
  "du-toan/kiem-soat-chi-phi": {
   "tam": true,
   "hoc": [
    {
     "ten": "Theo dõi chi phí từng hạng mục",
     "mo": "dự toán một đằng, chi thực một nẻo thì phải biết sớm",
     "bai": [
      "co-nen-biet-ve-du-toan",
      "tham-my-va-chi-phi"
     ],
     "biet": "du-toan"
    },
    {
     "ten": "Quản lý phát sinh",
     "mo": "ghi nhận, báo khách, chốt bằng văn bản",
     "bai": [
      "dung-lam",
      "cam-ket-tang-cung-cong-suc",
      "ky-nho-hop-dong"
     ],
     "biet": "quan-ly"
    },
    {
     "ten": "Làm việc với thầu phụ và nhà cung cấp",
     "mo": "so giá, chốt giá, thanh toán theo mốc",
     "bai": [
      "giao-viec-nha-thau",
      "di-cung-thau-phu"
     ],
     "biet": "quan-ly"
    }
   ],
   "o": [
    {
     "ten": "Công ty thiết kế – thi công trọn gói",
     "mo": "thấy tiền đi từ hợp đồng tới thanh toán",
     "bai": [
      "tron-goi-khong-phai-tu-lam-tat-ca",
      "cai-gia-cua-lam-tong-thau"
     ]
    },
    {
     "ten": "Ban quản lý dự án của chủ đầu tư",
     "mo": "học nhìn chi phí từ phía người trả tiền",
     "bai": [
      "ai-la-nguoi-qlda",
      "qlda-giai-doan"
     ]
    },
    {
     "ten": "Đi theo một quản lý dự án",
     "mo": "học cách giữ ngân sách mà công trình vẫn đẹp",
     "bai": [
      "hoc-viec",
      "ai-se-chi-cho-em"
     ]
    }
   ],
   "buoc": [
    {
     "ten": "Cập nhật chi phí công trình nhỏ",
     "bai": [
      "hoc-viec"
     ]
    },
    {
     "ten": "Kiểm soát chi phí một căn hộ",
     "bai": [
      "di-cong-trinh",
      "giao-viec-nha-thau"
     ]
    },
    {
     "ten": "Kiểm soát nhiều công trình cùng lúc",
     "bai": [
      "qlda-giai-doan",
      "ai-la-nguoi-qlda"
     ]
    },
    {
     "ten": "Quản lý dự án, hoặc kế toán công trình",
     "bai": [
      "cai-gia-cua-lam-tong-thau",
      "loi-nhuan-lam-thiet-ke",
      "von-khoi-nghiep-chi-phi-luong"
     ]
    }
   ]
  },
  "sale/tu-van-showroom": {
   "tam": true,
   "hoc": [
    {
     "ten": "Hiểu sản phẩm và vật liệu",
     "mo": "nói đúng về ván, phụ kiện, bảo hành",
     "bai": [
      "do-tot",
      "hoc-tu-nguoi-tho",
      "hoc-tu-quan-sat"
     ]
    },
    {
     "ten": "Nghe khách, hỏi đúng nhu cầu",
     "mo": "khách cần gì thật, khác với khách nói gì",
     "bai": [
      "hoc-tu-khach-hang",
      "hoc-de-giai-quyet-van-de"
     ]
    },
    {
     "ten": "Đọc mặt bằng, phác phương án nhanh",
     "mo": "vẽ tay hoặc 3D nhanh để khách thấy ngay",
     "bai": [
      "lam-mat-bang",
      "bo-tri-noi-that-nha-o"
     ],
     "biet": "ve-tay"
    }
   ],
   "o": [
    {
     "ten": "Showroom nội thất",
     "mo": "gặp khách mỗi ngày, học cách bán thật",
     "bai": [
      "hoc-tu-khach-hang",
      "di-lam-o-dau"
     ]
    },
    {
     "ten": "Cửa hàng vật liệu hoàn thiện",
     "mo": "biết giá, biết mẫu, biết thợ cần gì",
     "bai": [
      "hoc-tu-quan-sat",
      "hoc-tu-chuyen-gia"
     ]
    },
    {
     "ten": "Công ty thiết kế – thi công trọn gói",
     "mo": "tư vấn xong thấy luôn công trình thật",
     "bai": [
      "tron-goi-khong-phai-tu-lam-tat-ca",
      "mo-hinh-hoat-dong-nganh-noi-that"
     ]
    }
   ],
   "buoc": [
    {
     "ten": "Phụ tiếp khách, học sản phẩm",
     "bai": [
      "hoc-viec",
      "ai-se-chi-cho-em"
     ]
    },
    {
     "ten": "Tư vấn và chốt đơn nhỏ",
     "bai": [
      "hoc-tu-khach-hang",
      "mieng-moi-de-dang"
     ]
    },
    {
     "ten": "Tư vấn trọn căn hộ",
     "bai": [
      "bao-gia-qua-nguoi-quen",
      "dung-lam"
     ]
    },
    {
     "ten": "Trưởng nhóm showroom",
     "bai": [
      "lam-kinh-doanh-cai-gia-lam-chu",
      "chi-cho-nhan-su-khong-chi-co-luong"
     ]
    }
   ]
  },
  "sale/sale-du-an": {
   "tam": true,
   "hoc": [
    {
     "ten": "Tìm khách và giữ quan hệ",
     "mo": "khách giới thiệu lại mới là nguồn bền",
     "bai": [
      "bao-gia-qua-nguoi-quen",
      "uy-tin-khong-chuyen-nhuong"
     ]
    },
    {
     "ten": "Báo giá và đàm phán hợp đồng",
     "mo": "giá, mốc thanh toán, phạm vi nói cho rõ",
     "bai": [
      "hoc-lam-du-toan",
      "cam-ket-tang-cung-cong-suc",
      "ky-nho-hop-dong"
     ],
     "biet": "du-toan"
    },
    {
     "ten": "Hiểu thi công để hứa đúng",
     "mo": "hứa tiến độ và chất lượng mình giữ được",
     "bai": [
      "di-cong-trinh",
      "cong-trinh-noi-that-can-ai"
     ]
    }
   ],
   "o": [
    {
     "ten": "Công ty thiết kế – thi công trọn gói",
     "mo": "nhiều dự án, nhiều kiểu khách",
     "bai": [
      "tron-goi-khong-phai-tu-lam-tat-ca",
      "tai-sao-lam-tong-thau"
     ]
    },
    {
     "ten": "Công ty nội thất có xưởng riêng",
     "mo": "biết xưởng làm được gì, giá nào",
     "bai": [
      "thi-cong-khong-can-xuong",
      "mo-hinh-hoat-dong-nganh-noi-that"
     ]
    },
    {
     "ten": "Đi theo một sale dự án lâu năm",
     "mo": "học cách mở lời và chốt hợp đồng",
     "bai": [
      "hoc-viec",
      "ai-se-chi-cho-em"
     ]
    }
   ],
   "buoc": [
    {
     "ten": "Phụ hồ sơ, theo sale chính",
     "bai": [
      "hoc-viec"
     ]
    },
    {
     "ten": "Tự chốt dự án nhỏ",
     "bai": [
      "mieng-moi-de-dang",
      "bao-gia-qua-nguoi-quen"
     ]
    },
    {
     "ten": "Phụ trách dự án lớn tới bàn giao",
     "bai": [
      "qlda-giai-doan",
      "cam-ket-tang-cung-cong-suc"
     ]
    },
    {
     "ten": "Trưởng nhóm kinh doanh dự án",
     "bai": [
      "lam-kinh-doanh-cai-gia-lam-chu",
      "phi-gioi-thieu-phi-boi-tron"
     ]
    }
   ]
  },
  "sale/truong-nhom-kinh-doanh": {
   "tam": true,
   "hoc": [
    {
     "ten": "Đặt chỉ tiêu và theo dõi số",
     "mo": "nhìn được ai đang tụt, vì sao tụt",
     "bai": [
      "lam-kinh-doanh-cai-gia-lam-chu",
      "loi-nhuan-lam-thiet-ke"
     ],
     "biet": "quan-ly"
    },
    {
     "ten": "Dạy và giữ nhân viên",
     "mo": "chỉ cách bán, chia hoa hồng cho công bằng",
     "bai": [
      "chi-cho-nhan-su-khong-chi-co-luong",
      "phi-gioi-thieu-phi-boi-tron"
     ],
     "biet": "quan-ly"
    },
    {
     "ten": "Làm việc với thiết kế và thi công",
     "mo": "sale hứa, bên làm phải giữ được",
     "bai": [
      "tron-goi-khong-phai-tu-lam-tat-ca",
      "di-cung-thau-phu"
     ]
    }
   ],
   "o": [
    {
     "ten": "Công ty nội thất đang mở rộng",
     "mo": "có đội sale, có số liệu để học",
     "bai": [
      "mo-hinh-hoat-dong-nganh-noi-that",
      "di-lam-o-dau"
     ]
    },
    {
     "ten": "Công ty thiết kế – thi công trọn gói",
     "mo": "sale chịu trách nhiệm tới khi bàn giao",
     "bai": [
      "tai-sao-lam-tong-thau",
      "cai-gia-cua-lam-tong-thau"
     ]
    },
    {
     "ten": "Đi theo một giám đốc kinh doanh",
     "mo": "học cách chia việc, chia tiền",
     "bai": [
      "hoc-viec",
      "khong-con-truc-tiep-ve"
     ]
    }
   ],
   "buoc": [
    {
     "ten": "Sale giỏi, chốt đều mỗi tháng",
     "bai": [
      "bao-gia-qua-nguoi-quen",
      "mieng-moi-de-dang"
     ]
    },
    {
     "ten": "Dẫn một nhóm nhỏ",
     "bai": [
      "chi-cho-nhan-su-khong-chi-co-luong"
     ]
    },
    {
     "ten": "Trưởng nhóm, chịu chỉ tiêu cả nhóm",
     "bai": [
      "lam-kinh-doanh-cai-gia-lam-chu",
      "loi-nhuan-lam-thiet-ke"
     ]
    },
    {
     "ten": "Giám đốc kinh doanh, hoặc mở công ty",
     "bai": [
      "checklist-co-nen-lap-cong-ty",
      "von-khoi-nghiep-chi-phi-luong",
      "lap-cong-ty-chung-chi-phi-hang-thang"
     ]
    }
   ]
  }
 },
 "bai": {
  "ai-do-dat-tay-len-vai-ban": "Ai đó đặt tay lên vai bạn",
  "ai-la-nguoi-qlda": "Ai là người QLDA?",
  "ai-se-chi-cho-em": "Ai sẽ chỉ cho em?",
  "ban-co-hop-nghe-noi-that": "Bạn có phù hợp với nghề nội thất?",
  "bao-gia-qua-nguoi-quen": "Báo giá qua người quen",
  "bat-chuoc": "Bắt chước",
  "bo-tri-noi-that-nha-o": "Bố trí nội thất nhà ở",
  "buoi-ngoai-khoa-quan-ca-phe": "Một buổi ngoại khóa",
  "cai-gia-cua-lam-tong-thau": "Cái giá của việc làm tổng thầu",
  "cam-ket-tang-cung-cong-suc": "Cam kết nên tăng cùng công sức",
  "chan-nghe": "Chán nghề",
  "checklist-co-nen-lap-cong-ty": "Checklist: tôi đã nên thành lập công ty chưa?",
  "chi-cho-nhan-su-khong-chi-co-luong": "Chi cho nhân sự không chỉ có tiền lương",
  "chin-huong-tu-hoc": "Các hướng tự học nghề thiết kế nội thất",
  "chuyen-gia-tu-van-chuyen-sau": "Phát triển thành chuyên gia tư vấn chuyên sâu",
  "co-nen-biet-ve-du-toan": "Có nên biết về dự toán không?",
  "co-nen-lam-b-phay": "Có nên làm B’ hay không?",
  "cong-cu-thanh-gioi-han": "Khi công cụ trở thành giới hạn",
  "cong-trinh-noi-that-can-ai": "Một công trình nội thất cần những ai?",
  "di-cong-trinh": "Đi công trình",
  "di-cung-thau-phu": "Đi cùng thầu phụ",
  "di-giay-chat": "Đi giày chật",
  "di-lam-o-dau": "Đi làm ở đâu để học nghề?",
  "do-thu-vien": "Đồ thư viện",
  "do-tot": "Đồ tốt",
  "don-gia-thiet-ke-noi-that": "Đơn giá thiết kế nội thất",
  "dung-lam": "Đừng làm",
  "em-tich-duoc-bao-nhieu-o": "Em tích được bao nhiêu ô nào?",
  "giao-viec-nha-thau": "Giao việc cho các nhà thầu",
  "gioi-han-nguoi-lam-noi-that": "Những giới hạn của người làm nội thất",
  "hoc-de-giai-quyet-van-de": "Học để giải quyết vấn đề",
  "hoc-lam-du-toan": "Học làm dự toán",
  "hoc-mot-cach-say-me": "Học một cách say mê",
  "hoc-phan-mem": "Học phần mềm",
  "hoc-qua-sach-bao-internet": "Học qua sách báo và Internet",
  "hoc-sinh-o-tinh": "Một bất lợi rất thực tế với học sinh ở tỉnh",
  "hoc-tu-chuyen-gia": "Học từ các chuyên gia",
  "hoc-tu-cuoc-thi": "Học từ các cuộc thi thiết kế",
  "hoc-tu-khach-hang": "Học từ khách hàng và dự án thực tế",
  "hoc-tu-nguoi-tho": "Học từ người thợ",
  "hoc-tu-quan-sat": "Học từ quan sát và trải nghiệm",
  "hoc-tu-trien-lam": "Học từ các cuộc triển lãm chuyên ngành",
  "hoc-ve-nang-khieu": "Học vẽ và năng khiếu mỹ thuật",
  "hoc-viec-tai-van-phong": "Học việc tại các văn phòng thiết kế – thi công nội thất",
  "hoc-viec": "Học việc",
  "ke-hoach-phat-trien-ca-nhan": "Kế hoạch phát triển cá nhân",
  "khach-di-thang-toi-thau-phu": "Khi khách hàng đi thẳng tới thầu phụ",
  "khau-hao-trong-1000-nam": "Khấu hao trong 1000 năm",
  "khong-con-truc-tiep-ve": "Khi người thiết kế không còn trực tiếp vẽ nhiều nữa",
  "khong-lam-nua-khong-lam-duoc": "Không làm nữa khác với không làm được",
  "kiem-thu-nhap-khi-dang-hoc": "Kiếm thu nhập từ nghề ngay khi đang học",
  "ky-nho-hop-dong": "“Ký nhờ” hợp đồng",
  "lam-kinh-doanh-cai-gia-lam-chu": "Làm kinh doanh",
  "lam-mat-bang": "Làm mặt bằng",
  "lam-rieng-kiem-duoc-bao-nhieu": "Một dự án thiết kế thực sự kiếm được bao nhiêu?",
  "lap-cong-ty-chung-chi-phi-hang-thang": "Lập công ty chung",
  "lo-thi-sao": "Lỡ thì sao",
  "lo-trinh-tu-hoc-24-thang": "Lộ trình tự học nghề thiết kế nội thất (từ 6 tháng đến 2 năm)",
  "loi-nhuan-lam-thiet-ke": "Lợi nhuận",
  "lua-chon-khong-di-tiep": "Lựa chọn không đi tiếp",
  "mieng-moi-de-dang": "Miếng mồi dễ dàng",
  "mo-hinh-hoat-dong-nganh-noi-that": "Mô hình hoạt động ngành nội thất",
  "nang-khieu-hoc-ve-de-thi": "Năng khiếu và học vẽ để thi",
  "nghien-cuu-dao-tao-viet-sach": "Hướng nghiên cứu, đào tạo và xuất bản tri thức",
  "phi-gioi-thieu-phi-boi-tron": "Các khoản chi tiêu chuẩn & không chính thức",
  "qlda-giai-doan": "QLDA tham gia ở những giai đoạn nào",
  "ra-doi-nhu-to-giay-trang": "Ra đời như tờ giấy trắng",
  "re-di-dau": "Rẽ đi đâu",
  "tai-sao-lam-tong-thau": "Tại sao lại làm tổng thầu?",
  "tay-ngang": "Học tại Mỹ thuật Công nghiệp",
  "tham-my-va-chi-phi": "Thẩm mỹ và chi phí",
  "theo-duoi-dam-me": "Theo đuổi đam mê thiết kế",
  "thi-cong-khong-can-xuong": "Hướng phát triển về thi công và sản xuất",
  "thiet-ke-khong-chi-la-ve": "Thiết kế không chỉ là vẽ",
  "tim-minh": "Tìm mình",
  "tron-goi-khong-phai-tu-lam-tat-ca": "Trọn gói không có nghĩa là phải tự làm tất cả",
  "tu-san-xuat-kinh-doanh-san-pham": "Tự sản xuất và kinh doanh sản phẩm",
  "tu-tao-duong-ray": "Chờ hay tự tạo đường ray",
  "uy-tin-khong-chuyen-nhuong": "Uy tín không thể chuyển nhượng",
  "von-khoi-nghiep-chi-phi-luong": "Nguồn vốn khởi nghiệp",
  "xay-dung-profile": "Xây dựng profile từ khi chưa đi làm"
 }
};
