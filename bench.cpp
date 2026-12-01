#include <iostream>
#include <thread>
#include <chrono>
#include <vector>

using namespace std;

static void run_process(long long iterations, double* elapsed_ms) {
    auto start = chrono::steady_clock::now();
    volatile long long acc = 0;
    for (long long i = 0; i < iterations; ++i) {
        acc += i;
    }
    auto end = chrono::steady_clock::now();
    *elapsed_ms = chrono::duration<double, milli>(end - start).count();
    (void)acc;
}

int main() {
    vector<double> delays(3, 0.0);
    auto total_start = chrono::steady_clock::now();

    thread t1(run_process, 25000000LL, &delays[0]);
    thread t2(run_process, 40000000LL, &delays[1]);
    thread t3(run_process, 55000000LL, &delays[2]);

    t1.join();
    t2.join();
    t3.join();

    auto total_end = chrono::steady_clock::now();
    double total_ms = chrono::duration<double, milli>(total_end - total_start).count();

    cout.setf(ios::fixed);
    cout.precision(2);
    for (int i = 0; i < 3; ++i) {
        cout << "Proceso " << (i + 1) << " - demora: " << delays[i] << " ms\n";
    }
    cout << "Demora total (3 procesos): " << total_ms << " ms\n";
    return 0;
}
