#include <chrono>
#include <functional>
#include <iomanip>
#include <iostream>
#include <thread>
#include <vector>

void run_process(int id, long long iterations, double& elapsed_ms) {
    auto start = std::chrono::steady_clock::now();
    volatile long long acc = 0;
    for (long long i = 0; i < iterations; ++i) {
        acc += i;
    }
    auto end = std::chrono::steady_clock::now();
    elapsed_ms = std::chrono::duration<double, std::milli>(end - start).count();
    (void)id;
    (void)acc;
}

int main() {
    std::vector<double> delays(3, 0.0);
    auto total_start = std::chrono::steady_clock::now();

    std::thread t1(run_process, 1, 25000000LL, std::ref(delays[0]));
    std::thread t2(run_process, 2, 40000000LL, std::ref(delays[1]));
    std::thread t3(run_process, 3, 55000000LL, std::ref(delays[2]));

    t1.join();
    t2.join();
    t3.join();

    auto total_end = std::chrono::steady_clock::now();
    double total_ms = std::chrono::duration<double, std::milli>(total_end - total_start).count();

    std::cout << std::fixed << std::setprecision(2);
    for (int i = 0; i < 3; ++i) {
        std::cout << "Proceso " << (i + 1) << " - demora: " << delays[i] << " ms\n";
    }
    std::cout << "Demora total (3 procesos): " << total_ms << " ms\n";
    return 0;
}
