from test_api_direct_chernihiv_sumy import post

if __name__ == "__main__":
    post("Чернігівська область", "clear")
    post("Сумська область", "clear")
    print("Очікувано: тестові тривоги зникнуть.")
    input("Готово. Натисни Enter...")
