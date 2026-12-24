#include <curl/curl.h>
#include <gpiod.h>
#include <chrono>
#include <fstream>
#include <iostream>
#include <string>
#include <thread>

constexpr const char* TELEMETRY_URL = "https://slouchbot.deployxa.online/api/telemetry";
constexpr const char* GPIO_CHIP = "/dev/gpiochip0";
constexpr unsigned int TRIG_PIN = 23;
constexpr unsigned int ECHO_PIN = 24;

constexpr const char* PWM_CHIP_PATH = "/sys/class/pwm/pwmchip0";
constexpr const char* PWM_CHANNEL_PATH = "/sys/class/pwm/pwmchip0/pwm0";
constexpr long PWM_PERIOD_NS = 20000000;
constexpr long SERVO_DOWN_NS = 600000;
constexpr long SERVO_UP_NS = 1500000;
constexpr double SLOUCH_THRESHOLD_CM = 30.0;

void write_sysfs(const std::string& path, const std::string& value) {
    std::ofstream fs(path);
    if (fs.is_open()) fs << value;
}

void init_hardware_pwm() {
    write_sysfs(std::string(PWM_CHIP_PATH) + "/export", "0");
    std::this_thread::sleep_for(std::chrono::milliseconds(100));
    write_sysfs(std::string(PWM_CHANNEL_PATH) + "/period", std::to_string(PWM_PERIOD_NS));
    write_sysfs(std::string(PWM_CHANNEL_PATH) + "/duty_cycle", std::to_string(SERVO_DOWN_NS));
    write_sysfs(std::string(PWM_CHANNEL_PATH) + "/enable", "1");
}

void set_flag_raised(bool raised) {
    write_sysfs(std::string(PWM_CHANNEL_PATH) + "/duty_cycle",
                std::to_string(raised ? SERVO_UP_NS : SERVO_DOWN_NS));
}

void send_telemetry_async(bool slouching, double distance_cm) {
    std::thread([slouching, distance_cm]() {
        CURL* curl = curl_easy_init();
        if (!curl) return;
        std::string payload = "{\"slouching\":" + std::string(slouching ? "true" : "false") +
                              ",\"distanceCm\":" + std::to_string(distance_cm) + "}";
        struct curl_slist* headers = curl_slist_append(nullptr, "Content-Type: application/json");
        curl_easy_setopt(curl, CURLOPT_URL, TELEMETRY_URL);
        curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headers);
        curl_easy_setopt(curl, CURLOPT_POSTFIELDS, payload.c_str());
        curl_easy_setopt(curl, CURLOPT_SSL_VERIFYPEER, 0L); // Avoid CA bundle issues on minimal Buildroot
        curl_easy_setopt(curl, CURLOPT_TIMEOUT, 3L);
        curl_easy_perform(curl);
        curl_slist_free_all(headers);
        curl_easy_cleanup(curl);
    }).detach();
}

double measure_distance_cm(gpiod_line* trig, gpiod_line* echo) {
    using namespace std::chrono;
    gpiod_line_set_value(trig, 1);
    std::this_thread::sleep_for(microseconds(10));
    gpiod_line_set_value(trig, 0);

    auto t0 = steady_clock::now();
    while (gpiod_line_get_value(echo) == 0) {
        if (duration_cast<milliseconds>(steady_clock::now() - t0).count() > 30) return -1.0;
    }
    auto start = steady_clock::now();
    while (gpiod_line_get_value(echo) == 1) {
        if (duration_cast<milliseconds>(steady_clock::now() - start).count() > 30) return -1.0;
    }
    auto end = steady_clock::now();
    return ((duration_cast<nanoseconds>(end - start).count() / 1000.0) * 0.0343) / 2.0;
}

int main() {
    curl_global_init(CURL_GLOBAL_ALL);
    gpiod_chip* chip = gpiod_chip_open(GPIO_CHIP);
    if (!chip) return 1;

    gpiod_line* trig = gpiod_chip_get_line(chip, TRIG_PIN);
    gpiod_line* echo = gpiod_chip_get_line(chip, ECHO_PIN);
    gpiod_line_request_output(trig, "spineline", 0);
    gpiod_line_request_input(echo, "spineline");

    init_hardware_pwm();
    bool flag_up = false;

    while (true) {
        double dist = measure_distance_cm(trig, echo);
        if (dist > 2.0 && dist < SLOUCH_THRESHOLD_CM && !flag_up) {
            set_flag_raised(true);
            flag_up = true;
            send_telemetry_async(true, dist);
        } else if (dist >= SLOUCH_THRESHOLD_CM && flag_up) {
            set_flag_raised(false);
            flag_up = false;
            send_telemetry_async(false, dist);
        }
        std::this_thread::sleep_for(std::chrono::milliseconds(250));
    }
}
